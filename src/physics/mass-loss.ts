import { StellarState, Phase } from '../types';
import { M_sun, L_sun, R_sun, yr } from '../constants';
import { totalZ } from './composition';

/**
 * Reimers wind mass loss rate (RGB/AGB)
 * dM/dt = -4×10⁻¹³ η_R (L/L☉)(R/R☉)/(M/M☉) M☉/yr
 */
export function reimersWindRate(L: number, R: number, M: number, eta: number = 0.5): number {
  const rate = -4e-13 * eta * (L / L_sun) * (R / R_sun) / (M / M_sun); // M_sun/yr
  return rate * M_sun / yr; // g/s
}

/**
 * Massive-star wind mass loss rate
 * dM/dt ~ -10⁻⁶ (L/L☉)^1.5 (Z/Z☉)^0.5 M☉/yr for L > 10⁵ L☉
 */
export function massiveStarWindRate(L: number, Z: number): number {
  if (L < 1e4 * L_sun) return 0;
  const rate = -1e-6 * Math.pow(L / L_sun, 1.5) * Math.pow(Z / 0.02, 0.5); // M_sun/yr
  return rate * M_sun / yr; // g/s
}

/** Compute mass loss rate for current state */
export function computeMassLoss(state: StellarState): number {
  const Z = totalZ(state.composition);

  switch (state.phase) {
    case Phase.RGB:
    case Phase.AGB:
      // Reimers wind with enhanced rate on AGB
      const eta = state.phase === Phase.AGB ? 1.0 : 0.5;
      return reimersWindRate(state.luminosity, state.radius, state.mass, eta);

    case Phase.MAIN_SEQUENCE:
    case Phase.HORIZONTAL_BRANCH:
      // Massive star winds
      if (state.luminosity > 1e4 * L_sun) {
        return massiveStarWindRate(state.luminosity, Z);
      }
      return 0;

    default:
      return 0;
  }
}
