import { G, a_rad, c as c_light } from '../../constants';

/**
 * Schwarzschild criterion for convective instability.
 *
 * ∇_rad = (3κLP) / (16πacGmT⁴)
 *
 * Convective if ∇_rad > ∇_ad
 */

/** Compute radiative temperature gradient */
export function nablaRad(
  kappa: number,   // opacity (cm²/g)
  L: number,       // luminosity (erg/s)
  P: number,       // pressure (dyn/cm²)
  m: number,       // enclosed mass (g)
  T: number,       // temperature (K)
): number {
  if (m <= 0 || T <= 0) return 0;
  const ac = a_rad * c_light;
  return (3 * kappa * L * P) / (16 * Math.PI * ac * G * m * T * T * T * T);
}

/** Determine if a zone is convective */
export function isConvective(nabla_rad: number, nabla_ad: number): boolean {
  return nabla_rad > nabla_ad;
}

/** Effective temperature gradient: min(∇_rad, ∇_ad) for efficient convection */
export function effectiveNabla(nabla_rad: number, nabla_ad: number): number {
  // In convective zones, assume efficient convection: ∇ ≈ ∇_ad
  // In radiative zones: ∇ = ∇_rad
  return Math.min(nabla_rad, nabla_ad);
}
