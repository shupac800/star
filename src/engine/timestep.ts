import { StellarState } from '../types';
import { yr } from '../constants';

/**
 * Adaptive timestep controller.
 *
 * dt is constrained by fractional changes in core composition, luminosity, and radius:
 * dt = η · min(|X/(dX/dt)|, |L/(dL/dt)|, |R/(dR/dt)|, t_KH, t_nuc)
 *
 * Clamped to ≤2× previous dt.
 */
export class TimestepController {
  /** Safety factor (0 < η ≤ 1) */
  private eta = 0.02;

  /** Minimum allowed timestep */
  private dtMin = 1e2 * yr;  // 100 years

  /** Maximum allowed timestep */
  private dtMax = 5e7 * yr;  // 50 Myr

  computeTimestep(current: StellarState, previous: StellarState | null): number {
    const constraints: number[] = [];

    if (previous) {
      const dtPrev = current.dt;

      // Core composition constraint (this is where the action is)
      if (previous.coreComposition.X > 0.001) {
        const dXdt = (current.coreComposition.X - previous.coreComposition.X) / dtPrev;
        if (Math.abs(dXdt) > 1e-30) {
          constraints.push(Math.abs(current.coreComposition.X / dXdt));
        }
      }

      // Core Y constraint (for He burning phases)
      if (previous.coreComposition.Y > 0.001) {
        const dYdt = (current.coreComposition.Y - previous.coreComposition.Y) / dtPrev;
        if (Math.abs(dYdt) > 1e-30) {
          constraints.push(Math.abs(current.coreComposition.Y / dYdt));
        }
      }

      // Luminosity constraint
      if (previous.luminosity > 0) {
        const dLdt = (current.luminosity - previous.luminosity) / dtPrev;
        if (Math.abs(dLdt) > 1e-30) {
          constraints.push(Math.abs(current.luminosity / dLdt));
        }
      }

      // Radius constraint
      if (previous.radius > 0) {
        const dRdt = (current.radius - previous.radius) / dtPrev;
        if (Math.abs(dRdt) > 1e-30) {
          constraints.push(Math.abs(current.radius / dRdt));
        }
      }
    }

    // Nuclear timescale: t_nuc ~ X_core * M * Q_H / L
    if (current.luminosity > 0 && current.coreComposition.X > 0.001) {
      const Q_H = 6.3e18; // erg/g
      const t_nuc = current.coreComposition.X * current.mass * Q_H / current.luminosity;
      constraints.push(t_nuc);
    }

    // Kelvin-Helmholtz timescale: t_KH ~ GM²/(RL)
    if (current.luminosity > 0 && current.radius > 0) {
      const G = 6.6743e-8;
      const t_KH = G * current.mass * current.mass / (current.radius * current.luminosity);
      constraints.push(t_KH);
    }

    let dt: number;
    if (constraints.length > 0) {
      dt = this.eta * Math.min(...constraints);
    } else {
      dt = this.dtMin;
    }

    // Clamp to ≤2× previous
    if (previous) {
      dt = Math.min(dt, 2.0 * current.dt);
    }

    // Apply absolute bounds
    dt = Math.max(dt, this.dtMin);
    dt = Math.min(dt, this.dtMax);

    return dt;
  }
}
