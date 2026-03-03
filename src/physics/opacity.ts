import { Composition } from '../types';
import { totalZ } from './composition';

/**
 * Bound-free (Kramers) opacity
 * κ_bf = 4.34×10²⁵ Z(1+X)ρT^(-3.5) cm²/g
 */
export function kappaBoundFree(rho: number, T: number, X: number, Z: number): number {
  return 4.34e25 * Z * (1 + X) * rho * Math.pow(T, -3.5);
}

/**
 * Free-free (Kramers) opacity
 * κ_ff = 3.68×10²² (X+Y)(1+X)ρT^(-3.5)
 */
export function kappaFreeFree(rho: number, T: number, X: number, Y: number): number {
  return 3.68e22 * (X + Y) * (1 + X) * rho * Math.pow(T, -3.5);
}

/**
 * Electron scattering opacity
 * κ_es = 0.20(1+X)
 */
export function kappaElectronScattering(X: number): number {
  return 0.20 * (1 + X);
}

/**
 * Total Rosseland mean opacity (harmonic mean of Kramers + electron scattering)
 * 1/κ = 1/(κ_bf + κ_ff) + 1/κ_es
 */
export function opacityTotal(rho: number, T: number, comp: Composition): number {
  const Z = totalZ(comp);
  const kBf = kappaBoundFree(rho, T, comp.X, Z);
  const kFf = kappaFreeFree(rho, T, comp.X, comp.Y);
  const kEs = kappaElectronScattering(comp.X);

  const kKramers = kBf + kFf;

  // Harmonic mean
  if (kKramers < 1e-30) return kEs;
  return 1.0 / (1.0 / kKramers + 1.0 / kEs);
}
