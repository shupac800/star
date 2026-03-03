import { Endpoint, StellarState, Phase } from '../types';
import { M_sun } from '../constants';

/**
 * Initial-final mass relation for white dwarfs
 * M_WD ≈ 0.394 + 0.109 * M_initial (Kalirai et al. 2008, simplified)
 */
export function whiteDwarfMass(initialMass: number): number {
  const Mi = initialMass / M_sun;
  const Mwd = Math.min(Math.max(0.394 + 0.109 * Mi, 0.5), 1.4);
  return Mwd * M_sun;
}

/**
 * Determine endpoint type based on initial mass
 * < ~8 M☉ → white dwarf
 * 8-25 M☉ → neutron star
 * > ~25 M☉ → black hole
 */
export function determineEndpoint(initialMass: number): Endpoint {
  const Mi = initialMass / M_sun;
  if (Mi < 8) return Endpoint.WHITE_DWARF;
  if (Mi < 25) return Endpoint.NEUTRON_STAR;
  return Endpoint.BLACK_HOLE;
}

/** Check if star has reached its endpoint */
export function isTerminated(state: StellarState): boolean {
  const phase = state.phase;
  return (
    phase === Phase.WHITE_DWARF ||
    phase === Phase.NEUTRON_STAR ||
    phase === Phase.BLACK_HOLE ||
    phase === Phase.SUPERNOVA
  );
}

/** Convert supernova to final remnant phase */
export function resolveSupernova(state: StellarState): Phase {
  const endpoint = determineEndpoint(state.initialMass);
  if (endpoint === Endpoint.NEUTRON_STAR) return Phase.NEUTRON_STAR;
  return Phase.BLACK_HOLE;
}
