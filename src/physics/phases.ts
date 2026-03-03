import { Phase, StellarState } from '../types';
import { M_sun } from '../constants';

/**
 * Detect the current evolutionary phase based on stellar state.
 *
 * Phase transitions are detected from physical conditions:
 * - Main sequence: core H burning (X_core > 0.01)
 * - Subgiant: H exhausted in core, shell burning beginning
 * - RGB: deep convective envelope, shell H burning, growing He core
 * - Helium burning phases: core He burning
 * - AGB: double shell burning
 * - Advanced burning: C, Ne, O, Si burning for massive stars
 * - Endpoints: WD, NS, BH
 */
export function detectPhase(state: StellarState, prevPhase: Phase): Phase {
  const M = state.mass / M_sun;
  const coreComp = state.coreComposition;
  const envComp = state.composition;

  // Terminal phases are sticky
  if (prevPhase === Phase.WHITE_DWARF || prevPhase === Phase.NEUTRON_STAR || prevPhase === Phase.BLACK_HOLE) {
    return prevPhase;
  }
  if (prevPhase === Phase.SUPERNOVA) {
    return prevPhase; // Will be advanced to NS/BH by endpoints module
  }

  // Silicon burning → check for iron core → endpoint
  if (prevPhase === Phase.SILICON_BURNING) {
    if (coreComp.X_Fe > 0.4) {
      return Phase.SUPERNOVA;
    }
    return Phase.SILICON_BURNING;
  }

  // Oxygen burning → silicon
  if (prevPhase === Phase.OXYGEN_BURNING) {
    if (state.T_c > 2.7e9 && coreComp.X_Si > 0.1) {
      return Phase.SILICON_BURNING;
    }
    return Phase.OXYGEN_BURNING;
  }

  // Neon burning → oxygen
  if (prevPhase === Phase.NEON_BURNING) {
    if (state.T_c > 1.5e9 && coreComp.X_O > 0.1) {
      return Phase.OXYGEN_BURNING;
    }
    return Phase.NEON_BURNING;
  }

  // Carbon burning → neon/oxygen
  if (prevPhase === Phase.CARBON_BURNING) {
    if (state.T_c > 1.2e9) {
      return Phase.NEON_BURNING;
    }
    return Phase.CARBON_BURNING;
  }

  // AGB → check for advanced burning (massive) or endpoint (low mass)
  if (prevPhase === Phase.AGB) {
    if (state.initialMass / M_sun > 8 && state.T_c > 5e8) {
      return Phase.CARBON_BURNING;
    }
    // Low/intermediate mass: AGB continues until envelope lost → WD
    if (envComp.X < 0.01 && coreComp.Y < 0.01) {
      return Phase.WHITE_DWARF;
    }
    return Phase.AGB;
  }

  // Horizontal branch → AGB
  if (prevPhase === Phase.HORIZONTAL_BRANCH) {
    if (coreComp.Y < 0.01) {
      return Phase.AGB;
    }
    return Phase.HORIZONTAL_BRANCH;
  }

  // Helium flash → HB
  if (prevPhase === Phase.HELIUM_FLASH) {
    return Phase.HORIZONTAL_BRANCH;
  }

  // RGB → He ignition
  if (prevPhase === Phase.RGB) {
    // Low-mass degenerate He flash: core mass ~ 0.45 M_sun
    if (state.initialMass / M_sun < 2.3) {
      if (state.coreMass / M_sun > 0.43) {
        return Phase.HELIUM_FLASH;
      }
    } else {
      // Non-degenerate He ignition
      if (state.T_c > 1e8 && coreComp.Y > 0.5) {
        return Phase.HORIZONTAL_BRANCH;
      }
    }
    return Phase.RGB;
  }

  // Subgiant → RGB
  if (prevPhase === Phase.SUBGIANT) {
    // RGB when luminosity has risen significantly and radius is large
    const L_sun_val = 3.828e33;
    const R_sun_val = 6.957e10;
    if (state.radius / R_sun_val > 3.0 * Math.pow(M, 0.8) || state.luminosity / L_sun_val > 5.0 * Math.pow(M, 3)) {
      return Phase.RGB;
    }
    return Phase.SUBGIANT;
  }

  // Main sequence → subgiant
  if (prevPhase === Phase.MAIN_SEQUENCE || prevPhase === Phase.ZAMS) {
    // Core H exhaustion
    if (coreComp.X < 0.01) {
      return Phase.SUBGIANT;
    }
    if (prevPhase === Phase.ZAMS) {
      return Phase.MAIN_SEQUENCE;
    }
    return Phase.MAIN_SEQUENCE;
  }

  return prevPhase;
}

/** Phase color for UI display */
export function phaseColor(phase: Phase): string {
  switch (phase) {
    case Phase.ZAMS: return '#4488ff';
    case Phase.MAIN_SEQUENCE: return '#4488ff';
    case Phase.SUBGIANT: return '#88aaff';
    case Phase.RGB: return '#ff6644';
    case Phase.HELIUM_FLASH: return '#ffaa00';
    case Phase.HORIZONTAL_BRANCH: return '#ffcc44';
    case Phase.AGB: return '#ff4422';
    case Phase.CARBON_BURNING: return '#ff8800';
    case Phase.NEON_BURNING: return '#ff6600';
    case Phase.OXYGEN_BURNING: return '#ff4400';
    case Phase.SILICON_BURNING: return '#ff2200';
    case Phase.WHITE_DWARF: return '#aaccff';
    case Phase.SUPERNOVA: return '#ffffff';
    case Phase.NEUTRON_STAR: return '#ccccff';
    case Phase.BLACK_HOLE: return '#444444';
    default: return '#888888';
  }
}
