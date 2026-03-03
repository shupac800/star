// Physical constants in CGS units

/** Gravitational constant (cm³ g⁻¹ s⁻²) */
export const G = 6.6743e-8;

/** Speed of light (cm/s) */
export const c = 2.9979e10;

/** Boltzmann constant (erg/K) */
export const k_B = 1.3807e-16;

/** Stefan-Boltzmann constant (erg cm⁻² s⁻¹ K⁻⁴) */
export const sigma_SB = 5.6704e-5;

/** Radiation constant a = 4σ/c (erg cm⁻³ K⁻⁴) */
export const a_rad = 4 * sigma_SB / c;

/** Atomic mass unit (g) */
export const m_H = 1.6726e-24;

/** Electron mass (g) */
export const m_e = 9.1094e-28;

/** Planck constant (erg·s) */
export const h_planck = 6.6261e-27;

/** Pi */
export const PI = Math.PI;

// Solar units
/** Solar mass (g) */
export const M_sun = 1.989e33;

/** Solar luminosity (erg/s) */
export const L_sun = 3.828e33;

/** Solar radius (cm) */
export const R_sun = 6.957e10;

/** Solar effective temperature (K) */
export const T_sun = 5778;

/** Solar metallicity */
export const Z_sun = 0.02;

// Time units
/** Year in seconds */
export const yr = 3.1557e7;

/** Megayear in seconds */
export const Myr = 3.1557e13;

/** Gigayear in seconds */
export const Gyr = 3.1557e16;
