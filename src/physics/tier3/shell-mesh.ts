import { ShellProfile } from '../../types';
import { G, PI, k_B, m_H, a_rad, sigma_SB } from '../../constants';
import { equationOfState } from '../eos';
import { opacityTotal } from '../opacity';
import { computeNuclearRates } from '../nuclear/reactions';
import { Composition } from '../../types';
import { nablaRad, isConvective, effectiveNabla } from '../tier2/convection';

/**
 * Lagrangian radial zone discretization for Henyey solver.
 *
 * Each zone holds variables at the zone boundary (mass shell interface):
 * r, P, T, L as functions of m (Lagrangian mass coordinate).
 */
export interface MeshZone {
  // Independent variable
  m: number;         // enclosed mass (g) — zone boundary

  // Dependent variables (the 4 unknowns at each mesh point)
  r: number;         // radius (cm)
  P: number;         // pressure (dyn/cm²)
  T: number;         // temperature (K)
  L: number;         // luminosity (erg/s)

  // Derived quantities
  rho: number;       // density
  kappa: number;     // opacity
  epsilon: number;   // energy generation rate
  nabla: number;     // temperature gradient
  nabla_ad: number;  // adiabatic gradient
  nabla_rad: number; // radiative gradient
  isConvective: boolean;
  mu: number;        // mean molecular weight at this zone
  comp: Composition; // composition at this zone
}

/**
 * Create initial mesh with N zones, spaced in mass coordinate.
 * Uses a polytropic model as initial guess.
 */
export function createMesh(
  N: number,
  totalMass: number,
  totalRadius: number,
  centralRho: number,
  centralT: number,
  surfaceT: number,
  mu: number,
  comp: Composition,
  totalL: number,
): MeshZone[] {
  const zones: MeshZone[] = [];

  for (let i = 0; i <= N; i++) {
    const frac = i / N;
    // Mass coordinate: slightly denser spacing near center
    const mFrac = frac * frac * (3 - 2 * frac); // Smooth Hermite interpolation
    const m = mFrac * totalMass;

    // Initial guess: power-law profiles
    const r = totalRadius * Math.pow(frac, 1.0); // roughly linear
    const rho = centralRho * Math.pow(Math.max(1 - frac, 1e-6), 3);
    const T = centralT * Math.pow(Math.max(1 - frac, 1e-4), 0.8);
    const P = equationOfState(rho, Math.max(T, surfaceT), mu).P;

    // Luminosity: concentrated in core
    const L = totalL * Math.min(mFrac * 3, 1);

    const kappa = opacityTotal(Math.max(rho, 1e-20), Math.max(T, 1000), comp);
    const rates = computeNuclearRates(rho, T, comp);
    const eos = equationOfState(rho, T, mu);
    const nrad = m > 0 && T > 0 ? nablaRad(kappa, L, P, m, T) : 0;
    const conv = isConvective(nrad, eos.nabla_ad);

    zones.push({
      m,
      r: Math.max(r, 1e5), // avoid zero radius
      P: Math.max(P, 1e5),
      T: Math.max(T, surfaceT * 0.5),
      L: Math.max(L, 0),
      rho: Math.max(rho, 1e-20),
      kappa,
      epsilon: rates.epsilon_total,
      nabla: conv ? eos.nabla_ad : nrad,
      nabla_ad: eos.nabla_ad,
      nabla_rad: nrad,
      isConvective: conv,
      mu,
      comp: { ...comp },
    });
  }

  return zones;
}

/** Update derived quantities for all zones */
export function updateDerived(zones: MeshZone[]): void {
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const eos = equationOfState(z.rho, z.T, z.mu);
    z.rho = z.P > 0 && z.T > 0 ? eos.P > 0 ? z.rho : 1e-10 : 1e-10;

    // Recompute rho from P and T
    const P_rad = a_rad * z.T * z.T * z.T * z.T / 3;
    const P_gas = Math.max(z.P - P_rad, 1e-10);
    z.rho = P_gas * z.mu * m_H / (k_B * z.T);

    z.kappa = opacityTotal(Math.max(z.rho, 1e-20), Math.max(z.T, 1000), z.comp);
    const rates = computeNuclearRates(z.rho, z.T, z.comp);
    z.epsilon = rates.epsilon_total;

    const newEos = equationOfState(z.rho, z.T, z.mu);
    z.nabla_ad = newEos.nabla_ad;
    z.nabla_rad = z.m > 0 && z.T > 0 ? nablaRad(z.kappa, z.L, z.P, z.m, z.T) : 0;
    z.isConvective = isConvective(z.nabla_rad, z.nabla_ad);
    z.nabla = effectiveNabla(z.nabla_rad, z.nabla_ad);
  }
}

/** Convert mesh to ShellProfile array for display */
export function meshToProfiles(zones: MeshZone[]): ShellProfile[] {
  return zones.map(z => ({
    m: z.m,
    r: z.r,
    rho: z.rho,
    T: z.T,
    P: z.P,
    L: z.L,
    kappa: z.kappa,
    epsilon: z.epsilon,
    nabla: z.nabla,
    nabla_ad: z.nabla_ad,
    isConvective: z.isConvective,
  }));
}
