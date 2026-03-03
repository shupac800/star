import { Composition } from '../types';

/** Create initial composition from metallicity Z */
export function initialComposition(Z: number): Composition {
  // Primordial helium + enrichment: Y = 0.24 + 2Z (rough galactic enrichment)
  const Y = Math.min(0.24 + 2 * Z, 0.98 - Z);
  const X = 1.0 - Y - Z;

  // Distribute metals according to solar mixture ratios
  // Approximate solar-scaled metal fractions (by mass)
  const metalFracs = {
    X_C: 0.173,   // C-12
    X_N: 0.053,   // N-14
    X_O: 0.482,   // O-16
    X_Ne: 0.099,  // Ne-20
    X_Si: 0.067,  // Si-28
    X_Fe: 0.126,  // Fe-56
  };

  return {
    X,
    Y,
    X_C: Z * metalFracs.X_C,
    X_N: Z * metalFracs.X_N,
    X_O: Z * metalFracs.X_O,
    X_Ne: Z * metalFracs.X_Ne,
    X_Si: Z * metalFracs.X_Si,
    X_Fe: Z * metalFracs.X_Fe,
  };
}

/** Mean molecular weight μ from composition */
export function meanMolecularWeight(comp: Composition): number {
  // Fully ionized: 1/μ = 2X + 3Y/4 + Z/2
  const Z = comp.X_C + comp.X_N + comp.X_O + comp.X_Ne + comp.X_Si + comp.X_Fe;
  const invMu = 2 * comp.X + 0.75 * comp.Y + 0.5 * Z;
  return 1.0 / invMu;
}

/** CNO mass fraction */
export function X_CNO(comp: Composition): number {
  return comp.X_C + comp.X_N + comp.X_O;
}

/** Total metallicity Z */
export function totalZ(comp: Composition): number {
  return comp.X_C + comp.X_N + comp.X_O + comp.X_Ne + comp.X_Si + comp.X_Fe;
}

/** Normalize composition so fractions sum to 1 */
export function normalizeComposition(comp: Composition): Composition {
  const total = comp.X + comp.Y + comp.X_C + comp.X_N + comp.X_O + comp.X_Ne + comp.X_Si + comp.X_Fe;
  if (total <= 0) return comp;
  const f = 1.0 / total;
  return {
    X: comp.X * f,
    Y: comp.Y * f,
    X_C: comp.X_C * f,
    X_N: comp.X_N * f,
    X_O: comp.X_O * f,
    X_Ne: comp.X_Ne * f,
    X_Si: comp.X_Si * f,
    X_Fe: comp.X_Fe * f,
  };
}

/** Clone a composition object */
export function cloneComposition(comp: Composition): Composition {
  return { ...comp };
}
