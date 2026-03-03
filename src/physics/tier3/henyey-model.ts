import { StellarModel, StellarState, Phase, ShellProfile } from '../../types';
import { G, PI, sigma_SB, M_sun, L_sun, R_sun, yr, k_B, m_H, a_rad } from '../../constants';
import { initialComposition, meanMolecularWeight, cloneComposition, normalizeComposition } from '../composition';
import { equationOfState } from '../eos';
import { computeNuclearRates, computeCompositionRates } from '../nuclear/reactions';
import { detectPhase } from '../phases';
import { computeMassLoss } from '../mass-loss';
import { whiteDwarfMass, resolveSupernova } from '../endpoints';
import { MeshZone, createMesh, updateDerived, meshToProfiles } from './shell-mesh';
import { henyeyRelax } from './henyey-solver';

const N_ZONES = 100;

/**
 * Tier 3: Full Henyey Stellar Model
 *
 * Discretizes star into ~100 radial shells in Lagrangian mass coordinate,
 * solves the 4 stellar structure ODEs via Newton-Raphson relaxation.
 */
export class HenyeyModel implements StellarModel {
  private mesh: MeshZone[] = [];

  initialize(mass: number, metallicity: number): StellarState {
    const comp = initialComposition(metallicity);
    const mu = meanMolecularWeight(comp);
    const M = mass;
    const Msol = M / M_sun;

    // Initial estimates from homology
    let L: number, R: number;
    if (Msol < 1.3) {
      L = L_sun * Math.pow(Msol, 3.9) * Math.pow(mu / 0.613, 7.5);
      R = R_sun * Math.pow(Msol, 0.8) * Math.pow(mu / 0.613, 0.6);
    } else {
      L = L_sun * Math.pow(Msol, 3.1) * Math.pow(mu / 0.613, 4.0);
      R = R_sun * Math.pow(Msol, 0.57) * Math.pow(mu / 0.613, 0.2);
    }

    const T_eff = Math.pow(L / (4 * PI * R * R * sigma_SB), 0.25);
    const T_c = 1.57e7 * (mu / 0.613) * Msol / (R / R_sun);
    const rho_c = 76.0 * Msol / Math.pow(R / R_sun, 3);

    // Create mesh and relax
    this.mesh = createMesh(N_ZONES, M, R, rho_c, T_c, T_eff, mu, comp, L);
    const iters = henyeyRelax(this.mesh, M, 30, 1e-3);
    if (iters < 0) {
      console.warn('Henyey initial relaxation did not fully converge');
    }

    // Extract surface values from converged mesh
    const surface = this.mesh[this.mesh.length - 1];
    const center = this.mesh[0];
    const actualR = surface.r;
    const actualL = surface.L;
    const actualTeff = Math.pow(actualL / (4 * PI * actualR * actualR * sigma_SB), 0.25);

    const eos = equationOfState(center.rho, center.T, mu);
    const rates = computeNuclearRates(center.rho, center.T, comp);

    return {
      age: 0,
      dt: 1e10,
      mass: M,
      initialMass: M,
      luminosity: actualL > 0 ? actualL : L,
      radius: actualR > 0 ? actualR : R,
      T_eff: actualTeff > 0 ? actualTeff : T_eff,
      T_c: center.T > 0 ? center.T : T_c,
      rho_c: center.rho > 0 ? center.rho : rho_c,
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
      profiles: meshToProfiles(this.mesh),
    };
  }

  initializeFromState(state: StellarState): StellarState {
    const s = {
      ...state,
      composition: cloneComposition(state.composition),
      coreComposition: cloneComposition(state.coreComposition),
    };

    // Rebuild mesh from state
    this.mesh = createMesh(
      N_ZONES, s.mass, s.radius, s.rho_c, s.T_c, s.T_eff,
      s.mu, s.composition, s.luminosity,
    );
    henyeyRelax(this.mesh, s.mass, 20, 1e-3);
    s.profiles = meshToProfiles(this.mesh);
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

    // Luminosity-driven composition evolution
    this.evolveComposition(s, dt);

    // Update mesh compositions in core zones
    const coreFrac = s.coreMass > 0 ? s.coreMass / s.mass : 0.1;
    for (let i = 0; i < this.mesh.length; i++) {
      const mFrac = this.mesh[i].m / s.mass;
      if (mFrac < coreFrac) {
        this.mesh[i].comp = cloneComposition(s.coreComposition);
        this.mesh[i].mu = meanMolecularWeight(s.coreComposition);
      }
    }

    s.mu = meanMolecularWeight(s.composition);

    // Phase detection
    const newPhase = detectPhase(s, s.phase);
    if (newPhase !== s.phase) {
      this.handlePhaseTransition(s, newPhase);
    }
    s.phase = newPhase;

    // Re-relax the mesh (just a few iterations to track secular evolution)
    updateDerived(this.mesh);
    henyeyRelax(this.mesh, s.mass, 5, 1e-3);

    // Extract updated structure
    const surface = this.mesh[this.mesh.length - 1];
    const center = this.mesh[1]; // Zone 0 is boundary

    s.radius = surface.r;
    s.luminosity = Math.max(surface.L, 1e-3 * L_sun);
    s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
    s.T_c = center.T;
    s.rho_c = center.rho;
    s.P_c = center.P;

    // Fallback: if mesh solution drifts too far, use homology constraints
    const Msol = s.mass / M_sun;
    if (s.phase === Phase.MAIN_SEQUENCE || s.phase === Phase.ZAMS) {
      const muFrac = s.mu / 0.613;
      const L_hom = Msol < 1.3
        ? L_sun * Math.pow(Msol, 3.9) * Math.pow(muFrac, 7.5)
        : L_sun * Math.pow(Msol, 3.1) * Math.pow(muFrac, 4.0);
      // Blend: trust mesh but don't let it drift more than 10× from homology
      if (s.luminosity > 10 * L_hom || s.luminosity < 0.1 * L_hom) {
        s.luminosity = L_hom;
      }
    }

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

    s.profiles = meshToProfiles(this.mesh);
    s.age += dt;
    s.dt = dt;

    return s;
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
      s.coreComposition.Y = 0.98 - (s.coreComposition.X_C + s.coreComposition.X_N + s.coreComposition.X_O +
        s.coreComposition.X_Ne + s.coreComposition.X_Si + s.coreComposition.X_Fe);
      s.coreComposition = normalizeComposition(s.coreComposition);

      // Rebuild mesh for new phase
      this.mesh = createMesh(
        N_ZONES, s.mass, s.radius, s.rho_c, s.T_c, s.T_eff,
        s.mu, s.composition, s.luminosity,
      );
      henyeyRelax(this.mesh, s.mass, 20, 1e-3);
    }
    if (newPhase === Phase.WHITE_DWARF) {
      s.mass = whiteDwarfMass(s.initialMass);
      s.radius = 0.01 * R_sun * Math.pow(M_sun / s.mass, 1.0 / 3.0);
      s.luminosity = 1e-2 * L_sun;
      s.T_eff = Math.pow(s.luminosity / (4 * PI * s.radius * s.radius * sigma_SB), 0.25);
    }
  }
}
