// All shared interfaces for the stellar evolution simulator

/** Tracked nuclear species */
export interface Composition {
  X: number;      // Hydrogen mass fraction
  Y: number;      // Helium-4 mass fraction
  X_C: number;    // Carbon-12
  X_N: number;    // Nitrogen-14
  X_O: number;    // Oxygen-16
  X_Ne: number;   // Neon-20
  X_Si: number;   // Silicon-28
  X_Fe: number;   // Iron-56
}

/** Evolutionary phases */
export enum Phase {
  ZAMS = 'ZAMS',
  MAIN_SEQUENCE = 'Main Sequence',
  SUBGIANT = 'Subgiant',
  RGB = 'Red Giant Branch',
  HELIUM_FLASH = 'Helium Flash',
  HORIZONTAL_BRANCH = 'Horizontal Branch',
  AGB = 'AGB',
  CARBON_BURNING = 'Carbon Burning',
  NEON_BURNING = 'Neon Burning',
  OXYGEN_BURNING = 'Oxygen Burning',
  SILICON_BURNING = 'Silicon Burning',
  WHITE_DWARF = 'White Dwarf',
  SUPERNOVA = 'Supernova',
  NEUTRON_STAR = 'Neutron Star',
  BLACK_HOLE = 'Black Hole',
}

/** Endpoint types */
export enum Endpoint {
  WHITE_DWARF = 'White Dwarf',
  NEUTRON_STAR = 'Neutron Star',
  BLACK_HOLE = 'Black Hole',
}

/** Model tier */
export enum Tier {
  HOMOLOGY = 1,
  POLYTROPIC = 2,
  HENYEY = 3,
}

/** Full state of a star at a point in time */
export interface StellarState {
  // Time
  age: number;          // seconds
  dt: number;           // current timestep (seconds)

  // Global properties
  mass: number;         // g (current mass, may differ from initial due to mass loss)
  initialMass: number;  // g
  luminosity: number;   // erg/s
  radius: number;       // cm
  T_eff: number;        // K (effective/surface temperature)

  // Central conditions
  T_c: number;          // K
  rho_c: number;        // g/cm³
  P_c: number;          // dyn/cm²

  // Composition (envelope / mean)
  composition: Composition;

  // Core properties (for post-MS phases)
  coreMass: number;     // g
  coreComposition: Composition;

  // Phase
  phase: Phase;

  // Nuclear energy generation
  epsilon_pp: number;   // erg/g/s
  epsilon_cno: number;
  epsilon_3a: number;
  epsilon_total: number;

  // Mass loss rate
  dMdt: number;         // g/s (negative = losing mass)

  // Mean molecular weight
  mu: number;

  // Internal structure profiles (Tier 2/3 only)
  profiles?: ShellProfile[];
}

/** Radial shell profile for Tier 2/3 */
export interface ShellProfile {
  m: number;      // enclosed mass (g)
  r: number;      // radius (cm)
  rho: number;    // density (g/cm³)
  T: number;      // temperature (K)
  P: number;      // pressure (dyn/cm²)
  L: number;      // luminosity (erg/s)
  kappa: number;  // opacity (cm²/g)
  epsilon: number; // energy generation (erg/g/s)
  nabla: number;  // temperature gradient
  nabla_ad: number;
  isConvective: boolean;
}

/** History point for plotting */
export interface HistoryPoint {
  age: number;
  logL: number;       // log10(L/L_sun)
  logTeff: number;    // log10(T_eff)
  mass: number;       // M/M_sun
  radius: number;     // R/R_sun
  X: number;
  Y: number;
  X_C: number;
  X_O: number;
  X_Ne: number;
  X_Si: number;
  X_Fe: number;
  phase: Phase;
}

/** Messages from main thread to worker */
export type WorkerCommand =
  | { type: 'init'; mass: number; metallicity: number; tier: Tier }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'setSpeed'; stepsPerFrame: number }
  | { type: 'changeTier'; tier: Tier }
  | { type: 'reset'; mass: number; metallicity: number; tier: Tier };

/** Messages from worker to main thread */
export type WorkerMessage =
  | { type: 'stateUpdate'; state: StellarState; history: HistoryPoint[] }
  | { type: 'phaseChange'; phase: Phase; age: number }
  | { type: 'terminated'; endpoint: Endpoint; state: StellarState; history: HistoryPoint[] };

/** Abstract stellar model interface - all tiers implement this */
export interface StellarModel {
  /** Initialize model for given initial conditions */
  initialize(mass: number, metallicity: number): StellarState;

  /** Evolve one timestep, return new state */
  evolve(state: StellarState, dt: number): StellarState;

  /** Initialize model from an existing state (for tier switching) */
  initializeFromState(state: StellarState): StellarState;
}
