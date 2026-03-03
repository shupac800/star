import { MeshZone, updateDerived } from './shell-mesh';
import { applyCenterBC, applySurfaceBC, computeResiduals } from './boundary';
import { equationOfState } from '../eos';
import { opacityTotal } from '../opacity';
import { computeNuclearRates } from '../nuclear/reactions';
import { nablaRad, isConvective as isConv, effectiveNabla } from '../tier2/convection';
import { a_rad, k_B, m_H } from '../../constants';

/**
 * Henyey solver: block-tridiagonal Newton-Raphson relaxation.
 *
 * Solves the stellar structure equations on the mesh by:
 * 1. Computing residuals of the finite-difference equations
 * 2. Forming the Jacobian (numerically, via finite differences)
 * 3. Solving the block-tridiagonal system for corrections
 * 4. Applying damped corrections
 * 5. Iterating until convergence
 */

const NVARS = 4; // r, P, T, L per zone

/** Extract the 4 variables from a zone as an array */
function getVars(z: MeshZone): number[] {
  return [z.r, z.P, z.T, z.L];
}

/** Set the 4 variables on a zone from an array */
function setVars(z: MeshZone, vars: number[]): void {
  z.r = Math.max(vars[0], 1e5);
  z.P = Math.max(vars[1], 1e5);
  z.T = Math.max(vars[2], 100);
  z.L = Math.max(vars[3], 0);
}

/**
 * Perform one Henyey relaxation iteration.
 *
 * Returns the maximum relative correction (for convergence check).
 */
export function henyeyIteration(
  zones: MeshZone[],
  totalMass: number,
  damping: number = 0.5,
): number {
  const N = zones.length - 1; // Number of intervals

  // Apply boundary conditions
  applyCenterBC(zones);
  applySurfaceBC(zones, totalMass);
  updateDerived(zones);

  // Compute all residuals
  const residuals: number[][] = [];
  for (let i = 0; i < N; i++) {
    const res = computeResiduals(zones[i], zones[i + 1]);
    residuals.push(res);
  }

  // Total residual norm
  let totalResidual = 0;
  for (const res of residuals) {
    for (const r of res) totalResidual += r * r;
  }

  if (totalResidual < 1e-30) return 0; // Already converged

  // Compute Jacobian numerically and solve via simplified iteration
  // For efficiency in the browser, we use a simplified approach:
  // Solve each zone's corrections using local Jacobian (block-diagonal approximation)
  const corrections: number[][] = [];

  for (let i = 1; i < N; i++) { // Skip boundary zones
    const z = zones[i];
    const vars = getVars(z);
    const eps = 1e-6; // Relative perturbation

    // Compute Jacobian row for residuals involving zone i
    // Residuals from interval i-1 (zones[i-1], zones[i]) and i (zones[i], zones[i+1])
    const J: number[][] = [];
    const resBase_left = computeResiduals(zones[i - 1], zones[i]);
    const resBase_right = i < N ? computeResiduals(zones[i], zones[i + 1]) : [0, 0, 0, 0];

    // Combined residual
    const resBase = resBase_left.map((r, j) => r + (resBase_right[j] || 0));

    for (let v = 0; v < NVARS; v++) {
      const delta = Math.max(Math.abs(vars[v]) * eps, 1e-20);
      const savedVar = vars[v];
      vars[v] += delta;
      setVars(z, vars);
      updateDerivedSingle(z);

      const resPerturbed_left = computeResiduals(zones[i - 1], zones[i]);
      const resPerturbed_right = i < N ? computeResiduals(zones[i], zones[i + 1]) : [0, 0, 0, 0];
      const resPerturbed = resPerturbed_left.map((r, j) => r + (resPerturbed_right[j] || 0));

      const col: number[] = [];
      for (let j = 0; j < NVARS; j++) {
        col.push((resPerturbed[j] - resBase[j]) / delta);
      }
      J.push(col);

      vars[v] = savedVar;
      setVars(z, vars);
      updateDerivedSingle(z);
    }

    // Solve 4×4 system: J·δx = -residual
    // Using Gaussian elimination
    const delta = solve4x4(J, resBase.map(r => -r));
    corrections.push(delta);
  }

  // Apply corrections with damping
  let maxRelCorr = 0;
  for (let i = 1; i < N; i++) {
    const z = zones[i];
    const vars = getVars(z);
    const corr = corrections[i - 1];

    for (let v = 0; v < NVARS; v++) {
      const relCorr = Math.abs(corr[v]) / (Math.abs(vars[v]) + 1e-30);
      maxRelCorr = Math.max(maxRelCorr, relCorr);
      vars[v] += damping * corr[v];
    }
    setVars(z, vars);
  }

  updateDerived(zones);
  return maxRelCorr;
}

/** Update derived quantities for a single zone */
function updateDerivedSingle(z: MeshZone): void {
  const P_rad = a_rad * z.T * z.T * z.T * z.T / 3;
  const P_gas = Math.max(z.P - P_rad, 1e-10);
  z.rho = P_gas * z.mu * m_H / (k_B * z.T);

  z.kappa = opacityTotal(Math.max(z.rho, 1e-20), Math.max(z.T, 1000), z.comp);
  const rates = computeNuclearRates(z.rho, z.T, z.comp);
  z.epsilon = rates.epsilon_total;

  const eos = equationOfState(z.rho, z.T, z.mu);
  z.nabla_ad = eos.nabla_ad;
  z.nabla_rad = z.m > 0 && z.T > 0 ? nablaRad(z.kappa, z.L, z.P, z.m, z.T) : 0;
  z.isConvective = isConv(z.nabla_rad, z.nabla_ad);
  z.nabla = effectiveNabla(z.nabla_rad, z.nabla_ad);
}

/** Solve a 4×4 linear system via Gaussian elimination with partial pivoting */
function solve4x4(J: number[][], rhs: number[]): number[] {
  // J is stored column-major: J[col][row]
  // Convert to augmented matrix A[row][col]
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    A.push([]);
    for (let j = 0; j < 4; j++) {
      A[i].push(J[j][i]);
    }
    A[i].push(rhs[i]);
  }

  // Forward elimination with partial pivoting
  for (let col = 0; col < 4; col++) {
    // Find pivot
    let maxVal = Math.abs(A[col][col]);
    let maxRow = col;
    for (let row = col + 1; row < 4; row++) {
      if (Math.abs(A[row][col]) > maxVal) {
        maxVal = Math.abs(A[row][col]);
        maxRow = row;
      }
    }
    // Swap
    if (maxRow !== col) {
      [A[col], A[maxRow]] = [A[maxRow], A[col]];
    }

    const pivot = A[col][col];
    if (Math.abs(pivot) < 1e-30) continue; // Singular

    for (let row = col + 1; row < 4; row++) {
      const factor = A[row][col] / pivot;
      for (let j = col; j < 5; j++) {
        A[row][j] -= factor * A[col][j];
      }
    }
  }

  // Back substitution
  const x = [0, 0, 0, 0];
  for (let i = 3; i >= 0; i--) {
    let sum = A[i][4];
    for (let j = i + 1; j < 4; j++) {
      sum -= A[i][j] * x[j];
    }
    x[i] = Math.abs(A[i][i]) > 1e-30 ? sum / A[i][i] : 0;
  }

  return x;
}

/**
 * Run the full Henyey relaxation to convergence.
 *
 * @param zones Mesh zones
 * @param totalMass Total stellar mass
 * @param maxIter Maximum iterations
 * @param tol Convergence tolerance (max relative correction)
 * @returns Number of iterations taken, or -1 if not converged
 */
export function henyeyRelax(
  zones: MeshZone[],
  totalMass: number,
  maxIter: number = 50,
  tol: number = 1e-4,
): number {
  for (let iter = 0; iter < maxIter; iter++) {
    const damping = iter < 5 ? 0.3 : 0.5; // More conservative early on
    const maxCorr = henyeyIteration(zones, totalMass, damping);

    if (maxCorr < tol) {
      return iter + 1;
    }
  }
  return -1; // Did not converge
}
