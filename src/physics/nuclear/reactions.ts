import { Composition } from '../../types';
import { X_CNO } from '../composition';

/** Nuclear energy generation rates */
export interface NuclearRates {
  epsilon_pp: number;    // erg/g/s
  epsilon_cno: number;
  epsilon_3a: number;
  epsilon_C: number;     // Carbon burning
  epsilon_Ne: number;    // Neon burning
  epsilon_O: number;     // Oxygen burning
  epsilon_Si: number;    // Silicon burning
  epsilon_total: number;
}

/** Composition change rates (mass fraction per second) */
export interface CompositionRates {
  dXdt: number;
  dYdt: number;
  dX_Cdt: number;
  dX_Ndt: number;
  dX_Odt: number;
  dX_Nedt: number;
  dX_Sidt: number;
  dX_Fedt: number;
}

// Energy releases per reaction (erg/g)
const Q_pp = 6.293e18;    // erg per gram of H burned to He
const Q_cno = 6.293e18;   // Same net reaction: 4H → He
const Q_3a = 5.867e17;    // erg per gram of He burned to C
const Q_C = 5.2e17;       // C burning
const Q_O = 5.0e17;       // O burning
const Q_Si = 1.9e17;      // Si burning to Fe

/**
 * PP chain energy generation rate
 * ε_pp = 2.4×10⁴ ρX² T₆^(-2/3) exp(-33.80/T₆^(1/3)) erg/g/s
 */
export function epsilonPP(rho: number, T: number, X: number): number {
  const T6 = T / 1e6;
  if (T6 < 1) return 0;
  const T6_13 = Math.pow(T6, 1.0 / 3.0);
  return 2.4e4 * rho * X * X * Math.pow(T6, -2.0 / 3.0) * Math.exp(-33.80 / T6_13);
}

/**
 * CNO cycle energy generation rate
 * ε_CNO = 4.4×10²⁵ ρXX_CNO T₆^(-2/3) exp(-152.28/T₆^(1/3))
 */
export function epsilonCNO(rho: number, T: number, X: number, Xcno: number): number {
  const T6 = T / 1e6;
  if (T6 < 5) return 0;
  const T6_13 = Math.pow(T6, 1.0 / 3.0);
  return 4.4e25 * rho * X * Xcno * Math.pow(T6, -2.0 / 3.0) * Math.exp(-152.28 / T6_13);
}

/**
 * Triple-alpha energy generation rate
 * ε_3α = 3.9×10¹¹ ρ²Y³ T₈^(-3) exp(-44.027/T₈)
 */
export function epsilon3Alpha(rho: number, T: number, Y: number): number {
  const T8 = T / 1e8;
  if (T8 < 0.5) return 0;
  return 3.9e11 * rho * rho * Y * Y * Y * Math.pow(T8, -3.0) * Math.exp(-44.027 / T8);
}

/**
 * Carbon burning rate
 * T_ign ~ 5×10⁸ K
 */
export function epsilonCarbon(rho: number, T: number, X_C: number): number {
  const T9 = T / 1e9;
  if (T9 < 0.4) return 0;
  const T9_13 = Math.pow(T9, 1.0 / 3.0);
  return 1.83e43 * rho * X_C * X_C * Math.pow(T9, -2.0 / 3.0) * Math.exp(-84.165 / T9_13);
}

/**
 * Neon burning (photodisintegration) rate
 * T_ign ~ 1.2×10⁹ K
 */
export function epsilonNeon(rho: number, T: number, X_Ne: number): number {
  const T9 = T / 1e9;
  if (T9 < 1.0) return 0;
  // Photodisintegration: Ne → O + He
  return 1.1e47 * rho * X_Ne * Math.pow(T9, -2.0 / 3.0) * Math.exp(-46.78 / T9);
}

/**
 * Oxygen burning rate
 * T_ign ~ 1.5×10⁹ K
 */
export function epsilonOxygen(rho: number, T: number, X_O: number): number {
  const T9 = T / 1e9;
  if (T9 < 1.2) return 0;
  const T9_13 = Math.pow(T9, 1.0 / 3.0);
  return 2.1e48 * rho * X_O * X_O * Math.pow(T9, -2.0 / 3.0) * Math.exp(-135.93 / T9_13);
}

/**
 * Silicon burning (quasi-equilibrium → Fe)
 * T_ign ~ 2.7×10⁹ K
 */
export function epsilonSilicon(rho: number, T: number, X_Si: number): number {
  const T9 = T / 1e9;
  if (T9 < 2.5) return 0;
  // Quasi-equilibrium approximation
  return 4.1e46 * rho * X_Si * Math.pow(T9, -2.0 / 3.0) * Math.exp(-179.2 / Math.pow(T9, 1.0 / 3.0));
}

/** Compute all nuclear energy generation rates */
export function computeNuclearRates(rho: number, T: number, comp: Composition): NuclearRates {
  const Xcno = X_CNO(comp);
  const eps_pp = epsilonPP(rho, T, comp.X);
  const eps_cno = epsilonCNO(rho, T, comp.X, Xcno);
  const eps_3a = epsilon3Alpha(rho, T, comp.Y);
  const eps_C = epsilonCarbon(rho, T, comp.X_C);
  const eps_Ne = epsilonNeon(rho, T, comp.X_Ne);
  const eps_O = epsilonOxygen(rho, T, comp.X_O);
  const eps_Si = epsilonSilicon(rho, T, comp.X_Si);

  return {
    epsilon_pp: eps_pp,
    epsilon_cno: eps_cno,
    epsilon_3a: eps_3a,
    epsilon_C: eps_C,
    epsilon_Ne: eps_Ne,
    epsilon_O: eps_O,
    epsilon_Si: eps_Si,
    epsilon_total: eps_pp + eps_cno + eps_3a + eps_C + eps_Ne + eps_O + eps_Si,
  };
}

/**
 * Compute composition change rates from nuclear burning.
 * Returns dX_i/dt for each species.
 */
export function computeCompositionRates(rho: number, T: number, comp: Composition): CompositionRates {
  const rates = computeNuclearRates(rho, T, comp);

  // H burning (PP + CNO): 4H → He
  const H_burn_rate = (rates.epsilon_pp + rates.epsilon_cno) / Q_pp;  // g(H)/g/s burned per gram of star

  // He burning (3α): 3He → C
  const He_burn_rate_3a = rates.epsilon_3a / Q_3a;

  // C burning: C+C → Ne, Na, Mg (simplified: 2C → Ne + He)
  const C_burn_rate = rates.epsilon_C / Q_C;

  // Ne photodisintegration: Ne → O + He
  const Ne_burn_rate = rates.epsilon_Ne > 0 ? rates.epsilon_Ne / 5e17 : 0;

  // O burning: 2O → Si + ...
  const O_burn_rate = rates.epsilon_O / Q_O;

  // Si burning: Si → Fe
  const Si_burn_rate = rates.epsilon_Si / Q_Si;

  return {
    dXdt: -H_burn_rate,
    dYdt: H_burn_rate - 3.0 * He_burn_rate_3a + C_burn_rate * 0.1 + Ne_burn_rate * 0.1,
    dX_Cdt: He_burn_rate_3a - 2.0 * C_burn_rate,
    dX_Ndt: 0, // N-14 is a CNO catalyst, approximately constant
    dX_Odt: -2.0 * O_burn_rate + Ne_burn_rate * 0.6,
    dX_Nedt: C_burn_rate * 0.8 - Ne_burn_rate,
    dX_Sidt: O_burn_rate - Si_burn_rate,
    dX_Fedt: Si_burn_rate,
  };
}
