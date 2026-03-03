import { StellarState, StellarModel, HistoryPoint, Phase, Tier } from '../types';
import { M_sun, L_sun, R_sun } from '../constants';
import { TimestepController } from './timestep';
import { HomologyModel } from '../physics/tier1/homology-model';
import { isTerminated } from '../physics/endpoints';

// Model factories — set by higher tiers when they're loaded
let polytropicModelFactory: (() => StellarModel) | null = null;
let henyeyModelFactory: (() => StellarModel) | null = null;

export function registerPolytropicModel(factory: () => StellarModel): void {
  polytropicModelFactory = factory;
}

export function registerHenyeyModel(factory: () => StellarModel): void {
  henyeyModelFactory = factory;
}

export class SimulationEngine {
  private model!: StellarModel;
  private state!: StellarState;
  private previousState: StellarState | null = null;
  private history: HistoryPoint[] = [];
  private timestepCtrl = new TimestepController();
  private tier: Tier = Tier.HOMOLOGY;
  private terminated = false;

  /** Create and initialize engine with given parameters */
  init(mass: number, metallicity: number, tier: Tier): void {
    this.tier = tier;
    this.model = this.createModel(tier);
    this.state = this.model.initialize(mass * M_sun, metallicity);
    this.previousState = null;
    this.history = [];
    this.terminated = false;
    this.recordHistory();
  }

  /** Change the model tier mid-simulation */
  changeTier(tier: Tier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    this.model = this.createModel(tier);
    this.state = this.model.initializeFromState(this.state);
  }

  /** Advance simulation by one physics step */
  step(): { state: StellarState; history: HistoryPoint[]; phaseChanged: Phase | null; terminated: boolean } {
    if (this.terminated) {
      return { state: this.state, history: this.history, phaseChanged: null, terminated: true };
    }

    const prevPhase = this.state.phase;

    // Compute adaptive timestep
    const dt = this.timestepCtrl.computeTimestep(this.state, this.previousState);

    // Evolve
    this.previousState = this.state;
    this.state = this.model.evolve(this.state, dt);

    // Record history
    this.recordHistory();

    // Check phase change
    let phaseChanged: Phase | null = null;
    if (this.state.phase !== prevPhase) {
      phaseChanged = this.state.phase;
    }

    // Check termination
    if (isTerminated(this.state)) {
      this.terminated = true;
    }

    return { state: this.state, history: this.history, phaseChanged, terminated: this.terminated };
  }

  getState(): StellarState {
    return this.state;
  }

  getHistory(): HistoryPoint[] {
    return this.history;
  }

  isTerminated(): boolean {
    return this.terminated;
  }

  private createModel(tier: Tier): StellarModel {
    switch (tier) {
      case Tier.HOMOLOGY:
        return new HomologyModel();
      case Tier.POLYTROPIC:
        if (polytropicModelFactory) return polytropicModelFactory();
        console.warn('Tier 2 not yet implemented, falling back to Tier 1');
        return new HomologyModel();
      case Tier.HENYEY:
        if (henyeyModelFactory) return henyeyModelFactory();
        console.warn('Tier 3 not yet implemented, falling back to Tier 1');
        return new HomologyModel();
      default:
        return new HomologyModel();
    }
  }

  private recordHistory(): void {
    const s = this.state;
    const point: HistoryPoint = {
      age: s.age,
      logL: Math.log10(Math.max(s.luminosity / L_sun, 1e-10)),
      logTeff: Math.log10(Math.max(s.T_eff, 100)),
      mass: s.mass / M_sun,
      radius: s.radius / R_sun,
      X: s.coreComposition.X,
      Y: s.coreComposition.Y,
      X_C: s.coreComposition.X_C,
      X_O: s.coreComposition.X_O,
      X_Ne: s.coreComposition.X_Ne,
      X_Si: s.coreComposition.X_Si,
      X_Fe: s.coreComposition.X_Fe,
      phase: s.phase,
    };
    this.history.push(point);

    // Thin history if it gets too long (keep max ~5000 points)
    if (this.history.length > 6000) {
      const thinned: HistoryPoint[] = [];
      // Keep every other point, but always keep phase transitions and last 500
      const cutoff = this.history.length - 500;
      for (let i = 0; i < cutoff; i++) {
        if (i % 2 === 0 || (i > 0 && this.history[i].phase !== this.history[i - 1].phase)) {
          thinned.push(this.history[i]);
        }
      }
      for (let i = cutoff; i < this.history.length; i++) {
        thinned.push(this.history[i]);
      }
      this.history = thinned;
    }
  }
}
