/**
 * Lane-Emden equation solver using RK4.
 *
 * Solves: (1/ξ²) d/dξ [ξ² dθ/dξ] = −θⁿ
 *
 * Expanded: θ'' + (2/ξ)θ' + θⁿ = 0
 * with θ(0)=1, θ'(0)=0
 *
 * Returns solution as arrays of (ξ, θ, θ').
 */
export interface LaneEmdenSolution {
  xi: number[];      // Dimensionless radius
  theta: number[];   // Dimensionless density parameter (ρ/ρ_c = θⁿ)
  dtheta: number[];  // dθ/dξ
  xi1: number;       // Surface: first zero of θ
  dtheta1: number;   // θ'(ξ₁) — slope at surface
}

/**
 * RK4 integration of the Lane-Emden equation.
 *
 * @param n Polytropic index
 * @param dxi Step size
 * @param maxXi Maximum ξ to integrate to
 */
export function solveLaneEmden(n: number, dxi: number = 0.001, maxXi: number = 50): LaneEmdenSolution {
  const xi: number[] = [];
  const theta: number[] = [];
  const dtheta: number[] = [];

  // Initial conditions: θ(0)=1, θ'(0)=0
  // At ξ=0 we have a singularity in (2/ξ)θ', so use series expansion:
  // θ ≈ 1 - ξ²/6 + (n/120)ξ⁴ + ...
  // θ' ≈ -ξ/3 + (n/30)ξ³ + ...
  let t = 1.0;   // θ
  let dt = 0.0;  // dθ/dξ
  let x = dxi;   // ξ (start slightly off zero to avoid singularity)

  // Use series for first step
  t = 1 - x * x / 6 + n * x * x * x * x / 120;
  dt = -x / 3 + n * x * x * x / 30;

  xi.push(0);
  theta.push(1);
  dtheta.push(0);

  xi.push(x);
  theta.push(t);
  dtheta.push(dt);

  // RK4 integration
  // ODE system: dθ/dξ = φ, dφ/dξ = -θⁿ - (2/ξ)φ
  function f(_x: number, _t: number, _dt: number): [number, number] {
    const dtdx = _dt;
    const d2tdx = _x > 0 ? -Math.pow(Math.max(_t, 0), n) - (2 / _x) * _dt : -1 / 3; // L'Hopital at origin
    return [dtdx, d2tdx];
  }

  while (x < maxXi && t > 0) {
    const [k1a, k1b] = f(x, t, dt);
    const [k2a, k2b] = f(x + dxi / 2, t + k1a * dxi / 2, dt + k1b * dxi / 2);
    const [k3a, k3b] = f(x + dxi / 2, t + k2a * dxi / 2, dt + k2b * dxi / 2);
    const [k4a, k4b] = f(x + dxi, t + k3a * dxi, dt + k3b * dxi);

    t += dxi * (k1a + 2 * k2a + 2 * k3a + k4a) / 6;
    dt += dxi * (k1b + 2 * k2b + 2 * k3b + k4b) / 6;
    x += dxi;

    if (t <= 0) {
      // Linear interpolation to find exact surface
      const tPrev = theta[theta.length - 1];
      const frac = tPrev / (tPrev - t);
      const xi1 = xi[xi.length - 1] + frac * dxi;
      const dtheta1 = dtheta[dtheta.length - 1] + frac * (dt - dtheta[dtheta.length - 1]);

      xi.push(xi1);
      theta.push(0);
      dtheta.push(dtheta1);

      return { xi, theta, dtheta, xi1, dtheta1 };
    }

    xi.push(x);
    theta.push(t);
    dtheta.push(dt);
  }

  // Didn't reach surface (shouldn't happen for n < 5)
  return {
    xi, theta, dtheta,
    xi1: x,
    dtheta1: dt,
  };
}

/**
 * Known Lane-Emden solutions for validation:
 * n=0: ξ₁ = √6 ≈ 2.449
 * n=1: ξ₁ = π ≈ 3.142
 * n=1.5: ξ₁ ≈ 3.654
 * n=3: ξ₁ ≈ 6.897
 * n=4: ξ₁ ≈ 14.972
 */
