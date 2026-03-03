import { MeshZone } from './shell-mesh';
import { G, PI, sigma_SB, k_B, m_H, a_rad } from '../../constants';
import { equationOfState } from '../eos';

/**
 * Boundary conditions for the stellar structure equations.
 *
 * Center (m=0):
 *   r = 0
 *   L = 0
 *
 * Surface (m=M):
 *   P = P_photosphere (optical depth τ = 2/3)
 *   T = T_eff (from L = 4πR²σT⁴)
 */

/** Apply center boundary conditions */
export function applyCenterBC(zones: MeshZone[]): void {
  const z0 = zones[0];
  z0.m = 0;
  z0.r = 0;
  z0.L = 0;
  // P and T at center are free (solved by Henyey)
}

/** Apply surface boundary conditions */
export function applySurfaceBC(zones: MeshZone[], totalMass: number): void {
  const zN = zones[zones.length - 1];
  zN.m = totalMass;

  // T_eff from Stefan-Boltzmann: L = 4πR²σT⁴
  if (zN.r > 0 && zN.L > 0) {
    zN.T = Math.pow(zN.L / (4 * PI * zN.r * zN.r * sigma_SB), 0.25);
  }

  // Surface pressure: P = 2g/(3κ) for photosphere at τ=2/3
  // g = GM/R²
  const g = G * totalMass / (zN.r * zN.r);
  const kappa_surface = 0.2 * (1 + 0.7); // electron scattering, rough approx for X~0.7
  zN.P = 2 * g / (3 * kappa_surface);

  // Update density from P, T
  const P_rad = a_rad * zN.T * zN.T * zN.T * zN.T / 3;
  const P_gas = Math.max(zN.P - P_rad, 1e-5);
  zN.rho = P_gas * zN.mu * m_H / (k_B * zN.T);
}

/**
 * Compute residuals of the 4 structure equations between zone i and i+1.
 *
 * The 4 equations in Lagrangian form:
 *   dr/dm = 1 / (4πr²ρ)
 *   dP/dm = -Gm / (4πr⁴)
 *   dL/dm = ε
 *   dT/dm = -GmT / (4πr⁴P) · ∇
 *
 * Finite-difference form (centered):
 *   r_{i+1} - r_i = (1/(4π r̄² ρ̄)) · Δm
 *   P_{i+1} - P_i = (-G m̄ / (4π r̄⁴)) · Δm
 *   L_{i+1} - L_i = ε̄ · Δm
 *   T_{i+1} - T_i = (-G m̄ T̄ / (4π r̄⁴ P̄)) · ∇̄ · Δm
 */
export function computeResiduals(z1: MeshZone, z2: MeshZone): [number, number, number, number] {
  const dm = z2.m - z1.m;
  if (dm <= 0) return [0, 0, 0, 0];

  // Averages (geometric mean for r, arithmetic for others)
  const r_avg = Math.sqrt(z1.r * z2.r) || (z1.r + z2.r) / 2;
  const m_avg = (z1.m + z2.m) / 2;
  const rho_avg = (z1.rho + z2.rho) / 2;
  const T_avg = (z1.T + z2.T) / 2;
  const P_avg = (z1.P + z2.P) / 2;
  const eps_avg = (z1.epsilon + z2.epsilon) / 2;
  const nabla_avg = (z1.nabla + z2.nabla) / 2;

  const fourPi = 4 * PI;

  // Residual 1: mass continuity
  const dr_expected = dm / (fourPi * r_avg * r_avg * Math.max(rho_avg, 1e-20));
  const res_r = (z2.r - z1.r) - dr_expected;

  // Residual 2: hydrostatic equilibrium
  const dP_expected = -G * m_avg / (fourPi * r_avg * r_avg * r_avg * r_avg) * dm;
  const res_P = (z2.P - z1.P) - dP_expected;

  // Residual 3: energy generation
  const dL_expected = eps_avg * dm;
  const res_L = (z2.L - z1.L) - dL_expected;

  // Residual 4: temperature gradient
  const dT_expected = -G * m_avg * T_avg / (fourPi * r_avg * r_avg * r_avg * r_avg * Math.max(P_avg, 1e-10)) * nabla_avg * dm;
  const res_T = (z2.T - z1.T) - dT_expected;

  return [res_r, res_P, res_L, res_T];
}
