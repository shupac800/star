import { k_B, m_H, a_rad } from '../constants';

/** Equation of state results */
export interface EosResult {
  P: number;         // Total pressure (dyn/cm²)
  P_gas: number;     // Gas pressure
  P_rad: number;     // Radiation pressure
  beta: number;      // P_gas / P
  nabla_ad: number;  // Adiabatic temperature gradient
}

/**
 * Equation of state: ideal gas + radiation pressure
 *
 * P = ρk_BT/(μm_H) + aT⁴/3
 */
export function equationOfState(rho: number, T: number, mu: number): EosResult {
  const P_gas = rho * k_B * T / (mu * m_H);
  const P_rad = a_rad * T * T * T * T / 3.0;
  const P = P_gas + P_rad;
  const beta = P > 0 ? P_gas / P : 1.0;

  // Adiabatic gradient for ideal gas + radiation mixture
  // ∇_ad = (8 - 6β) / (32 - 24β - 3β²)
  const nabla_ad = (8.0 - 6.0 * beta) / (32.0 - 24.0 * beta - 3.0 * beta * beta);

  return { P, P_gas, P_rad, beta, nabla_ad };
}

/** Pressure from density and temperature */
export function pressure(rho: number, T: number, mu: number): number {
  return rho * k_B * T / (mu * m_H) + a_rad * T * T * T * T / 3.0;
}

/** Density from pressure and temperature */
export function density(P: number, T: number, mu: number): number {
  const P_rad = a_rad * T * T * T * T / 3.0;
  const P_gas = Math.max(P - P_rad, 1e-30);
  return P_gas * mu * m_H / (k_B * T);
}
