import { StellarModel, StellarState, Phase, Composition, ShellProfile } from '../../types';
import { G, k_B, m_H, sigma_SB, PI, M_sun, L_sun, R_sun, a_rad, yr } from '../../constants';
import { initialComposition, meanMolecularWeight, cloneComposition, normalizeComposition } from '../composition';
import { equationOfState } from '../eos';
import { computeNuclearRates, computeCompositionRates } from '../nuclear/reactions';
import { opacityTotal } from '../opacity';
import { detectPhase } from '../phases';
import { computeMassLoss } from '../mass-loss';
import { whiteDwarfMass, resolveSupernova } from '../endpoints';
import { solveLaneEmden, LaneEmdenSolution } from './lane-emden';
import { nablaRad, isConvective } from './convection';

/**
 * Tier 2: Polytropic (Lane-Emden) Model
 *
 * Solves the Lane-Emden equation for internal structure, determines
 * radiative vs convective transport via Schwarzschild criterion.
 */
export class PolytropicModel implements StellarModel {
  private leSolution3: LaneEmdenSolution;
  private leSolution15: LaneEmdenSolution;

  constructor() {
    // Pre-compute Lane-Emden solutions for common indices
    this.leSolution3 = solveLaneEmden(3, 0.01);      // n=3 (radiative)
    this.leSolution15 = solveLaneEmden(1.5, 0.01);   // n=1.5 (convective)
  }

  initialize(mass: number, metallicity: number): StellarState {
    const comp = initialComposition(metallicity);
    const mu = meanMolecularWeight(comp);
    const M = mass;
    const Msol = M / M_sun;

    // Use Lane-Emden n=3 for radiative stars (M > 0.35 M_sun)
    // or n=1.5 for fully convective (M < 0.35 M_sun)
    const le = Msol > 0.35 ? this.leSolution3 : this.leSolution15;
    const n = Msol > 0.35 ? 3 : 1.5;

    // Determine central density and radius from mass and polytropic solution
    // From Lane-Emden: M = 4π ρ_c α³ (-ξ₁² θ'(ξ₁))
    // where α² = (n+1) K ρ_c^(1/n - 1) / (4πG)
    // For given M and R:
    // ρ_c = M / (4π R³ / ξ₁³ × (-ξ₁² θ'₁)) × ξ₁³ / ξ₁³
    // Actually: ρ_c = (M / (4π)) × ξ₁ / (-R³ θ'₁)

    // Estimate R from homology scaling
    let R: number;
    if (Msol < 0.43) {
      R = R_sun * Math.pow(Msol, 0.8);
    } else if (Msol < 1.3) {
      R = R_sun * Math.pow(Msol, 0.8) * Math.pow(mu / 0.613, 0.6);
    } else {
      R = R_sun * Math.pow(Msol, 0.57) * Math.pow(mu / 0.613, 0.2);
    }

    const xi1 = le.xi1;
    const dtheta1 = le.dtheta1;

    // ρ_c from Lane-Emden: ρ̄/ρ_c = 3|θ'₁|/(ξ₁)
    const rho_bar = M / ((4 / 3) * PI * R * R * R);
    const rho_c = rho_bar * xi1 / (3 * Math.abs(dtheta1));

    // T_c from virial / EOS
    const T_c = 1.57e7 * (mu / 0.613) * Msol / (R / R_sun);

    const eos = equationOfState(rho_c, T_c, mu);

    // Compute luminosity from nuclear energy generation
    const rates = computeNuclearRates(rho_c, T_c, comp);
    // Integrate ε over mass approximately: L ≈ ε_c × M × f (where f ~ 0.1 for concentrated burning)
    let L = rates.epsilon_total * M * 0.1;
    if (L < 1e-3 * L_sun) {
      // Fallback to homology
      if (Msol < 1.3) {
        L = L_sun * Math.pow(Msol, 3.9) * Math.pow(mu / 0.613, 7.5);
      } else {
        L = L_sun * Math.pow(Msol, 3.1) * Math.pow(mu / 0.613, 4.0);
      }
    }

    const T_eff = Math.pow(L / (4 * PI * R * R * sigma_SB), 0.25);

    // Build internal profiles
    const profiles = this.buildProfiles(le, n, M, R, rho_c, T_c, mu, comp, L);

    return {
      age: 0,
      dt: 1e10,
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
      profiles,
    };
  }

  initializeFromState(state: StellarState): StellarState {
    const s = {
      ...state,
      composition: cloneComposition(state.composition),
      coreComposition: cloneComposition(state.coreComposition),
    };
    // Rebuild profiles
    const Msol = s.mass / M_sun;
    const n = Msol > 0.35 ? 3 : 1.5;
    const le = Msol > 0.35 ? this.leSolution3 : this.leSolution15;
    s.profiles = this.buildProfiles(le, n, s.mass, s.radius, s.rho_c, s.T_c, s.mu, s.composition, s.luminosity);
    return s;
  }

  evolve(state: StellarState, dt: number): StellarState {
    const s = {
      ...state,
      composition: cloneComposition(state.composition),
      coreComposition: cloneComposition(state.coreComposition),
    };

    if (s.phase === Phase.SUPERNOVA) {
      s.phase = resolveSupernova(s);
      return s;
    }

    if (s.phase === Phase.WHITE_DWARF || s.phase === Phase.NEUTRON_STAR || s.phase === Phase.BLACK_HOLE) {
      s.age += dt;
      if (s.phase === Phase.WHITE_DWARF) {
        s.luminosity *= Math.exp(-dt / (1e9 * yr));
        s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
      }
      return s;
    }

    const Msol = s.mass / M_sun;

    // Luminosity-driven composition evolution (same logic as Tier 1)
    this.evolveComposition(s, dt);

    // Update mu
    s.mu = meanMolecularWeight(s.composition);

    // Phase detection
    const newPhase = detectPhase(s, s.phase);
    if (newPhase !== s.phase) {
      this.handlePhaseTransition(s, newPhase);
    }
    s.phase = newPhase;

    // Compute structure using Lane-Emden
    this.computeStructure(s);

    // Mass loss
    s.dMdt = computeMassLoss(s);
    if (s.dMdt < 0) {
      s.mass = Math.max(s.mass + s.dMdt * dt, s.coreMass + 0.01 * M_sun);
    }

    // WD check
    if (s.phase === Phase.AGB && s.mass - s.coreMass < 0.05 * M_sun) {
      s.phase = Phase.WHITE_DWARF;
      s.mass = s.coreMass;
      s.radius = 0.01 * R_sun * Math.pow(M_sun / s.mass, 1.0 / 3.0);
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

  private computeStructure(s: StellarState): void {
    const Msol = s.mass / M_sun;
    const mu = s.mu;
    const mu_core = meanMolecularWeight(s.coreComposition);

    // Determine polytropic index based on phase
    let n: number;
    const le_ref = Msol > 0.35 ? this.leSolution3 : this.leSolution15;

    switch (s.phase) {
      case Phase.ZAMS:
      case Phase.MAIN_SEQUENCE: {
        n = Msol > 0.35 ? 3 : 1.5;
        // L from nuclear burning, integrated over structure
        const muFrac = mu / 0.613;
        if (Msol < 1.3) {
          s.luminosity = L_sun * Math.pow(Msol, 3.9) * Math.pow(muFrac, 7.5);
          s.radius = R_sun * Math.pow(Msol, 0.8) * Math.pow(muFrac, 0.6);
        } else {
          s.luminosity = L_sun * Math.pow(Msol, 3.1) * Math.pow(muFrac, 4.0);
          s.radius = R_sun * Math.pow(Msol, 0.57) * Math.pow(muFrac, 0.2);
        }
        break;
      }
      case Phase.SUBGIANT: {
        n = 3;
        const muFrac = mu_core / 0.613;
        s.luminosity = L_sun * Math.pow(Msol, 3.5) * Math.pow(muFrac, 2.0);
        s.radius = R_sun * Math.pow(Msol, 0.8) * Math.pow(muFrac, 1.5);
        break;
      }
      case Phase.RGB: {
        n = 1.5; // Deep convective envelope
        const Mc = s.coreMass / M_sun;
        s.luminosity = 2.3e5 * Math.pow(Mc, 6) * L_sun;
        const T_hayashi = 3500 + 1000 * Math.min(Msol / 5, 1);
        s.radius = Math.sqrt(s.luminosity / (4 * PI * sigma_SB * Math.pow(T_hayashi, 4)));
        break;
      }
      case Phase.HORIZONTAL_BRANCH: {
        n = 3;
        const Mc = s.coreMass / M_sun;
        s.luminosity = Msol < 2.3 ? 50 * L_sun * Math.pow(Mc / 0.45, 2) : 2 * L_sun * Math.pow(Msol, 3);
        s.radius = 10 * R_sun * Math.pow(Msol, 0.5);
        break;
      }
      case Phase.AGB: {
        n = 1.5;
        const Mc = s.coreMass / M_sun;
        s.luminosity = 3e5 * Math.pow(Mc, 6) * L_sun;
        const T_hay = 3200 + 800 * Math.min(Msol / 5, 1);
        s.radius = Math.sqrt(s.luminosity / (4 * PI * sigma_SB * Math.pow(T_hay, 4)));
        break;
      }
      default: {
        n = 3;
        s.luminosity = L_sun * Math.pow(Msol, 2.5) * 10;
        s.radius = R_sun * Msol * 3;
      }
    }

    // T_eff
    if (s.radius > 0 && s.luminosity > 0) {
      s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
    }

    // Central conditions from Lane-Emden
    const xi1 = le_ref.xi1;
    const dtheta1 = le_ref.dtheta1;
    const rho_bar = s.mass / ((4 / 3) * PI * s.radius * s.radius * s.radius);
    s.rho_c = rho_bar * xi1 / (3 * Math.abs(dtheta1));
    s.T_c = 1.57e7 * (mu / 0.613) * Msol / (s.radius / R_sun);

    // Override for post-MS
    if (s.phase === Phase.RGB || s.phase === Phase.AGB) {
      const Mc = s.coreMass / M_sun;
      const Rc = 0.01 * R_sun * Math.pow(M_sun / s.coreMass, 1.0 / 3.0);
      s.T_c = 1.57e7 * (mu_core / 0.613) * Mc / (Rc / R_sun);
      s.rho_c = 76.0 * Mc / Math.pow(Rc / R_sun, 3);
    } else if (s.phase === Phase.HORIZONTAL_BRANCH) {
      s.T_c = 1.5e8;
      s.rho_c = 1e4;
    }

    const eos = equationOfState(s.rho_c, s.T_c, s.mu);
    s.P_c = eos.P;

    // Build profiles
    const le = n === 1.5 ? this.leSolution15 : this.leSolution3;
    s.profiles = this.buildProfiles(le, n, s.mass, s.radius, s.rho_c, s.T_c, s.mu, s.composition, s.luminosity);
  }

  /** Build internal structure profiles from Lane-Emden solution */
  private buildProfiles(
    le: LaneEmdenSolution,
    n: number,
    M: number,
    R: number,
    rho_c: number,
    T_c: number,
    mu: number,
    comp: Composition,
    L_total: number,
  ): ShellProfile[] {
    const profiles: ShellProfile[] = [];
    const xi1 = le.xi1;
    const nShells = Math.min(le.xi.length, 100);
    const step = Math.max(1, Math.floor(le.xi.length / nShells));

    for (let i = 0; i < le.xi.length; i += step) {
      const xi = le.xi[i];
      const theta = Math.max(le.theta[i], 0);
      const frac = xi / xi1; // fractional radius

      // Physical quantities
      const r = R * frac;
      const rho = rho_c * Math.pow(theta, n);
      const T = T_c * theta; // For polytrope: T ∝ θ
      const P = equationOfState(rho, T, mu).P;

      // Enclosed mass: m(ξ) = 4π ρ_c (R/ξ₁)³ (-ξ² θ')
      const dth = le.dtheta[i];
      const alpha = R / xi1;
      const m = 4 * PI * rho_c * alpha * alpha * alpha * (-xi * xi * dth);

      // Luminosity: approximate as L(m) ∝ m/M × L_total for simple model
      // More accurately: integrate ε(r) from center
      const mFrac = M > 0 ? Math.min(m / M, 1) : 0;
      const Lshell = L_total * mFrac;

      // Opacity and convection
      const kappa = opacityTotal(Math.max(rho, 1e-20), Math.max(T, 1000), comp);
      const eos = equationOfState(rho, T, mu);
      const nrad = m > 0 && T > 0 ? nablaRad(kappa, Lshell, P, m, T) : 0;
      const conv = isConvective(nrad, eos.nabla_ad);

      // Nuclear energy generation at this shell
      const rates = computeNuclearRates(rho, T, comp);

      profiles.push({
        m: Math.max(m, 0),
        r,
        rho: Math.max(rho, 0),
        T: Math.max(T, 0),
        P: Math.max(P, 0),
        L: Math.max(Lshell, 0),
        kappa,
        epsilon: rates.epsilon_total,
        nabla: conv ? eos.nabla_ad : nrad,
        nabla_ad: eos.nabla_ad,
        isConvective: conv,
      });
    }

    return profiles;
  }

  /** Luminosity-driven composition evolution */
  private evolveComposition(s: StellarState, dt: number): void {
    const Msol = s.mass / M_sun;
    const Q_H = 6.3e18;
    const Q_He = 5.9e17;

    if (s.phase === Phase.MAIN_SEQUENCE || s.phase === Phase.ZAMS) {
      const f_burn = Msol < 0.35 ? 1.0 : (Msol < 2 ? 0.1 : 0.2);
      const M_burn = f_burn * s.mass;
      const dXdt = -s.luminosity / (Q_H * M_burn);
      s.coreComposition.X = Math.max(0, s.coreComposition.X + dXdt * dt);
      s.coreComposition.Y = Math.max(0, s.coreComposition.Y - dXdt * dt);
      s.coreComposition = normalizeComposition(s.coreComposition);
      if (Msol < 0.35) {
        s.composition.X = s.coreComposition.X;
        s.composition.Y = s.coreComposition.Y;
        s.composition = normalizeComposition(s.composition);
      }
    } else if (s.phase === Phase.HORIZONTAL_BRANCH) {
      const M_burn = Math.max(s.coreMass, 0.1 * M_sun);
      const dYdt = -s.luminosity / (Q_He * M_burn);
      s.coreComposition.Y = Math.max(0, s.coreComposition.Y + dYdt * dt);
      s.coreComposition.X_C = Math.max(0, s.coreComposition.X_C - dYdt * dt * 0.7);
      s.coreComposition.X_O = Math.max(0, s.coreComposition.X_O - dYdt * dt * 0.3);
      s.coreComposition = normalizeComposition(s.coreComposition);
    } else if (s.phase === Phase.CARBON_BURNING || s.phase === Phase.NEON_BURNING ||
               s.phase === Phase.OXYGEN_BURNING || s.phase === Phase.SILICON_BURNING) {
      const coreRates = computeCompositionRates(s.rho_c, s.T_c, s.coreComposition);
      s.coreComposition.X_C = Math.max(0, s.coreComposition.X_C + coreRates.dX_Cdt * dt);
      s.coreComposition.X_O = Math.max(0, s.coreComposition.X_O + coreRates.dX_Odt * dt);
      s.coreComposition.X_Ne = Math.max(0, s.coreComposition.X_Ne + coreRates.dX_Nedt * dt);
      s.coreComposition.X_Si = Math.max(0, s.coreComposition.X_Si + coreRates.dX_Sidt * dt);
      s.coreComposition.X_Fe = Math.max(0, s.coreComposition.X_Fe + coreRates.dX_Fedt * dt);
      s.coreComposition = normalizeComposition(s.coreComposition);
    }

    if (s.phase === Phase.RGB || s.phase === Phase.AGB || s.phase === Phase.SUBGIANT) {
      const dMcore = s.luminosity / Q_H * dt;
      s.coreMass = Math.min(s.coreMass + dMcore, s.mass * 0.95);
    }
  }

  private handlePhaseTransition(s: StellarState, newPhase: Phase): void {
    if (newPhase === Phase.SUBGIANT && s.coreMass === 0) {
      s.coreMass = (s.mass / M_sun < 1.3 ? 0.1 : 0.15) * s.mass;
    }
    if (newPhase === Phase.HELIUM_FLASH || (newPhase === Phase.HORIZONTAL_BRANCH && s.phase === Phase.RGB)) {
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
