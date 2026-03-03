import { StellarModel, StellarState, Phase, Composition } from '../../types';
import { G, k_B, m_H, sigma_SB, PI, M_sun, L_sun, R_sun, yr } from '../../constants';
import { initialComposition, meanMolecularWeight, cloneComposition, normalizeComposition, X_CNO } from '../composition';
import { equationOfState } from '../eos';
import { computeNuclearRates, computeCompositionRates } from '../nuclear/reactions';
import { opacityTotal } from '../opacity';
import { detectPhase } from '../phases';
import { computeMassLoss } from '../mass-loss';
import { whiteDwarfMass, resolveSupernova } from '../endpoints';

/**
 * Tier 1: Homology / Scaling Relations Model
 *
 * Uses mass-luminosity-radius relations from stellar structure theory
 * with explicit composition evolution driving secular changes.
 */
export class HomologyModel implements StellarModel {

  initialize(mass: number, metallicity: number): StellarState {
    const comp = initialComposition(metallicity);
    const mu = meanMolecularWeight(comp);
    const M = mass;
    const Msol = M / M_sun;

    // ZAMS luminosity and radius from homology
    const { L, R } = this.homologyLR(Msol, mu);
    const T_eff = Math.pow(L / (4 * PI * R * R * sigma_SB), 0.25);

    // Central conditions from virial theorem
    const T_c = 1.57e7 * (mu / 0.613) * (Msol) / (R / R_sun);
    const rho_c = 76.0 * (Msol) / Math.pow(R / R_sun, 3);
    const eos = equationOfState(rho_c, T_c, mu);

    const rates = computeNuclearRates(rho_c, T_c, comp);

    return {
      age: 0,
      dt: 1e10, // initial dt ~300 years
      mass: M,
      initialMass: M,
      luminosity: L,
      radius: R,
      T_eff,
      T_c,
      rho_c,
      P_c: eos.P,
      composition: comp,
      coreComposition: cloneComposition(comp),
      coreMass: 0,
      phase: Phase.ZAMS,
      epsilon_pp: rates.epsilon_pp,
      epsilon_cno: rates.epsilon_cno,
      epsilon_3a: rates.epsilon_3a,
      epsilon_total: rates.epsilon_total,
      dMdt: 0,
      mu,
    };
  }

  initializeFromState(state: StellarState): StellarState {
    return { ...state, coreComposition: cloneComposition(state.coreComposition), composition: cloneComposition(state.composition) };
  }

  evolve(state: StellarState, dt: number): StellarState {
    const s = {
      ...state,
      composition: cloneComposition(state.composition),
      coreComposition: cloneComposition(state.coreComposition),
    };

    // Resolve supernova if needed
    if (s.phase === Phase.SUPERNOVA) {
      s.phase = resolveSupernova(s);
      return s;
    }

    // Terminal states don't evolve
    if (s.phase === Phase.WHITE_DWARF || s.phase === Phase.NEUTRON_STAR || s.phase === Phase.BLACK_HOLE) {
      s.age += dt;
      // Cool the WD
      if (s.phase === Phase.WHITE_DWARF) {
        s.luminosity *= Math.exp(-dt / (1e9 * yr)); // ~Gyr cooling timescale
        s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
      }
      return s;
    }

    const Msol = s.mass / M_sun;

    // Evolve composition based on phase
    this.evolveComposition(s, dt);

    // Update mean molecular weight
    s.mu = meanMolecularWeight(s.composition);
    const mu_core = meanMolecularWeight(s.coreComposition);

    // Phase detection
    const newPhase = detectPhase(s, s.phase);

    // Handle phase transitions with special logic
    if (newPhase !== s.phase) {
      this.handlePhaseTransition(s, newPhase);
    }
    s.phase = newPhase;

    // Compute structure based on phase
    this.computeStructure(s);

    // Mass loss
    s.dMdt = computeMassLoss(s);
    if (s.dMdt < 0) {
      s.mass = Math.max(s.mass + s.dMdt * dt, s.coreMass + 0.01 * M_sun);
    }

    // Check for WD formation (low mass, envelope lost)
    if (s.phase === Phase.AGB && s.mass - s.coreMass < 0.05 * M_sun) {
      s.phase = Phase.WHITE_DWARF;
      s.mass = s.coreMass;
      s.radius = 0.01 * R_sun * Math.pow(M_sun / s.mass, 1.0 / 3.0); // WD radius ~ mass^(-1/3)
      s.luminosity = 1e-2 * L_sun;
      s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
    }

    // Nuclear rates
    const rates = computeNuclearRates(s.rho_c, s.T_c, s.coreComposition);
    s.epsilon_pp = rates.epsilon_pp;
    s.epsilon_cno = rates.epsilon_cno;
    s.epsilon_3a = rates.epsilon_3a;
    s.epsilon_total = rates.epsilon_total;

    s.age += dt;
    s.dt = dt;

    return s;
  }

  /** Homology luminosity and radius */
  private homologyLR(Msol: number, mu: number): { L: number; R: number } {
    const muFrac = mu / 0.613;

    let L: number, R: number;

    if (Msol < 0.43) {
      // Very low mass: fully convective
      L = L_sun * Math.pow(Msol, 2.3) * Math.pow(muFrac, 4.0);
      R = R_sun * Math.pow(Msol, 0.8) * Math.pow(muFrac, 0.3);
    } else if (Msol < 1.3) {
      // PP-dominated
      L = L_sun * Math.pow(Msol, 3.9) * Math.pow(muFrac, 7.5);
      R = R_sun * Math.pow(Msol, 0.8) * Math.pow(muFrac, 0.6);
    } else {
      // CNO-dominated
      L = L_sun * Math.pow(Msol, 3.1) * Math.pow(muFrac, 4.0);
      R = R_sun * Math.pow(Msol, 0.57) * Math.pow(muFrac, 0.2);
    }

    return { L, R };
  }

  /** Evolve composition over timestep */
  private evolveComposition(s: StellarState, dt: number): void {
    const Msol = s.mass / M_sun;

    // ── Luminosity-driven composition evolution ──
    // The local central ε is too low to drive realistic timescales because
    // it represents a single point; the integrated luminosity L = ∫ε dm
    // is the correct measure of total burning rate.
    //
    // Total H burned per second: dM_H/dt = L / Q_H
    // Core burning region mass ~ f_burn * M
    // dX_core/dt = -(L / Q_H) / M_burn

    const Q_H = 6.3e18;   // erg per gram of H → He
    const Q_He = 5.9e17;   // erg per gram of He → C (3α)
    const Q_C = 5.2e17;
    const Q_O = 5.0e17;
    const Q_Si = 1.9e17;

    if (s.phase === Phase.MAIN_SEQUENCE || s.phase === Phase.ZAMS) {
      // Core mass fraction actively burning H
      const f_burn = Msol < 0.35 ? 1.0 : (Msol < 2 ? 0.1 : 0.2);
      const M_burn = f_burn * s.mass;

      // H → He in core
      const dXdt = -s.luminosity / (Q_H * M_burn);
      s.coreComposition.X = Math.max(0, s.coreComposition.X + dXdt * dt);
      s.coreComposition.Y = Math.max(0, s.coreComposition.Y - dXdt * dt);
      s.coreComposition = normalizeComposition(s.coreComposition);

      // Fully convective stars: envelope tracks core
      if (Msol < 0.35) {
        s.composition.X = s.coreComposition.X;
        s.composition.Y = s.coreComposition.Y;
        s.composition = normalizeComposition(s.composition);
      }
    } else if (s.phase === Phase.HORIZONTAL_BRANCH) {
      // He → C in core via 3α
      const M_burn = Math.max(s.coreMass, 0.1 * M_sun);
      const dYdt = -s.luminosity / (Q_He * M_burn);
      s.coreComposition.Y = Math.max(0, s.coreComposition.Y + dYdt * dt);
      s.coreComposition.X_C = Math.max(0, s.coreComposition.X_C - dYdt * dt * 0.7);
      s.coreComposition.X_O = Math.max(0, s.coreComposition.X_O - dYdt * dt * 0.3);
      s.coreComposition = normalizeComposition(s.coreComposition);
    } else if (s.phase === Phase.CARBON_BURNING || s.phase === Phase.NEON_BURNING ||
               s.phase === Phase.OXYGEN_BURNING || s.phase === Phase.SILICON_BURNING) {
      // Advanced burning: use local rates (these are fast enough)
      const coreRates = computeCompositionRates(s.rho_c, s.T_c, s.coreComposition);
      s.coreComposition.X_C = Math.max(0, s.coreComposition.X_C + coreRates.dX_Cdt * dt);
      s.coreComposition.X_O = Math.max(0, s.coreComposition.X_O + coreRates.dX_Odt * dt);
      s.coreComposition.X_Ne = Math.max(0, s.coreComposition.X_Ne + coreRates.dX_Nedt * dt);
      s.coreComposition.X_Si = Math.max(0, s.coreComposition.X_Si + coreRates.dX_Sidt * dt);
      s.coreComposition.X_Fe = Math.max(0, s.coreComposition.X_Fe + coreRates.dX_Fedt * dt);
      s.coreComposition = normalizeComposition(s.coreComposition);
    }

    // Core mass growth during shell burning phases
    if (s.phase === Phase.RGB || s.phase === Phase.AGB || s.phase === Phase.SUBGIANT) {
      // H-shell burning builds the He core; rate = L / Q_H
      const dMcore = s.luminosity / Q_H * dt;
      s.coreMass = Math.min(s.coreMass + dMcore, s.mass * 0.95);
    }
  }

  /** Compute structure for current phase */
  private computeStructure(s: StellarState): void {
    const Msol = s.mass / M_sun;

    switch (s.phase) {
      case Phase.ZAMS:
      case Phase.MAIN_SEQUENCE: {
        // Use core μ for luminosity (L is very sensitive to core conditions)
        // and a blend for radius
        const mu_core = meanMolecularWeight(s.coreComposition);
        const { L, R } = this.homologyLR(Msol, mu_core);
        s.luminosity = L;
        s.radius = R;
        break;
      }

      case Phase.SUBGIANT: {
        // Transition: luminosity slightly increases, radius grows
        const { L: L_ms } = this.homologyLR(Msol, s.mu);
        const mu_core = meanMolecularWeight(s.coreComposition);
        // Luminosity increases with mu
        s.luminosity = L_ms * Math.pow(mu_core / 0.613, 2.0);
        // Radius expands
        s.radius = R_sun * Math.pow(Msol, 0.8) * Math.pow(mu_core / 0.613, 1.5);
        break;
      }

      case Phase.RGB: {
        // Core-mass-luminosity relation (Paczyński)
        const Mc = s.coreMass / M_sun;
        s.luminosity = 2.3e5 * Math.pow(Mc, 6) * L_sun;
        // RGB radius from L and Hayashi track T_eff ~ 3500-4500K
        const T_hayashi = 3500 + 1000 * Math.min(Msol / 5, 1);
        s.radius = Math.sqrt(s.luminosity / (4 * PI * sigma_SB * Math.pow(T_hayashi, 4)));
        break;
      }

      case Phase.HORIZONTAL_BRANCH: {
        // He core burning: L ~ 50 L☉ for low mass
        const Mc = s.coreMass / M_sun;
        if (Msol < 2.3) {
          s.luminosity = 50 * L_sun * Math.pow(Mc / 0.45, 2);
        } else {
          s.luminosity = L_sun * Math.pow(Msol, 3.0) * 2.0;
        }
        // Radius intermediate between MS and RGB
        s.radius = R_sun * 10 * Math.pow(Msol, 0.5);
        break;
      }

      case Phase.AGB: {
        // Similar to RGB but with higher luminosity
        const Mc = s.coreMass / M_sun;
        s.luminosity = 3e5 * Math.pow(Mc, 6) * L_sun;
        const T_hayashi = 3200 + 800 * Math.min(Msol / 5, 1);
        s.radius = Math.sqrt(s.luminosity / (4 * PI * sigma_SB * Math.pow(T_hayashi, 4)));
        break;
      }

      case Phase.CARBON_BURNING:
      case Phase.NEON_BURNING:
      case Phase.OXYGEN_BURNING:
      case Phase.SILICON_BURNING: {
        // Massive star advanced burning: high L, extended envelope
        s.luminosity = L_sun * Math.pow(Msol, 2.5) * 10;
        s.radius = R_sun * Msol * 3;
        break;
      }

      default:
        break;
    }

    // Update T_eff from L and R
    if (s.radius > 0 && s.luminosity > 0) {
      s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
    }

    // Central conditions
    s.T_c = 1.57e7 * (s.mu / 0.613) * Msol / (s.radius / R_sun);
    s.rho_c = 76.0 * Msol / Math.pow(s.radius / R_sun, 3);

    // Override central conditions for post-MS phases (core is more compact)
    if (s.phase === Phase.RGB || s.phase === Phase.AGB) {
      const Mc = s.coreMass / M_sun;
      const Rc = 0.01 * R_sun * Math.pow(M_sun / s.coreMass, 1.0 / 3.0); // degenerate core
      s.T_c = 1.57e7 * (meanMolecularWeight(s.coreComposition) / 0.613) * Mc / (Rc / R_sun);
      s.rho_c = 76.0 * Mc / Math.pow(Rc / R_sun, 3);
    } else if (s.phase === Phase.HORIZONTAL_BRANCH) {
      // He burning core
      s.T_c = 1.5e8;
      s.rho_c = 1e4;
    } else if (s.phase === Phase.CARBON_BURNING) {
      s.T_c = 6e8;
      s.rho_c = 1e6;
    } else if (s.phase === Phase.NEON_BURNING) {
      s.T_c = 1.3e9;
      s.rho_c = 1e7;
    } else if (s.phase === Phase.OXYGEN_BURNING) {
      s.T_c = 1.8e9;
      s.rho_c = 1e7;
    } else if (s.phase === Phase.SILICON_BURNING) {
      s.T_c = 3e9;
      s.rho_c = 1e8;
    }

    const eos = equationOfState(s.rho_c, s.T_c, s.mu);
    s.P_c = eos.P;
  }

  /** Handle special phase transition logic */
  private handlePhaseTransition(s: StellarState, newPhase: Phase): void {
    if (newPhase === Phase.SUBGIANT && s.coreMass === 0) {
      // Initialize core mass at end of MS
      const Msol = s.mass / M_sun;
      s.coreMass = (Msol < 1.3 ? 0.1 : 0.15) * s.mass;
    }

    if (newPhase === Phase.HELIUM_FLASH || (newPhase === Phase.HORIZONTAL_BRANCH && s.phase === Phase.RGB)) {
      // Post-flash: set up HB conditions
      s.coreComposition.X = 0;
      s.coreComposition.Y = 0.98 - (s.coreComposition.X_C + s.coreComposition.X_N + s.coreComposition.X_O + s.coreComposition.X_Ne + s.coreComposition.X_Si + s.coreComposition.X_Fe);
      s.coreComposition = normalizeComposition(s.coreComposition);
    }

    if (newPhase === Phase.WHITE_DWARF) {
      s.mass = whiteDwarfMass(s.initialMass);
      s.radius = 0.01 * R_sun * Math.pow(M_sun / s.mass, 1.0 / 3.0);
      s.luminosity = 1e-2 * L_sun;
      s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
    }
  }
}
