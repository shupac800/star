import { WorkerCommand, WorkerMessage, Tier, StellarState, HistoryPoint, Phase, Endpoint } from '../types';

export type StateUpdateCallback = (state: StellarState, history: HistoryPoint[]) => void;
export type PhaseChangeCallback = (phase: Phase, age: number) => void;
export type TerminatedCallback = (endpoint: Endpoint, state: StellarState, history: HistoryPoint[]) => void;

/**
 * Bridge between main thread and Web Worker for simulation communication.
 */
export class WorkerBridge {
  private worker: Worker;
  private onStateUpdate: StateUpdateCallback | null = null;
  private onPhaseChange: PhaseChangeCallback | null = null;
  private onTerminated: TerminatedCallback | null = null;

  constructor() {
    this.worker = new Worker(new URL('../engine/simulation-worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerMessage>) => this.handleMessage(e.data);
  }

  setCallbacks(
    onStateUpdate: StateUpdateCallback,
    onPhaseChange: PhaseChangeCallback,
    onTerminated: TerminatedCallback,
  ): void {
    this.onStateUpdate = onStateUpdate;
    this.onPhaseChange = onPhaseChange;
    this.onTerminated = onTerminated;
  }

  init(mass: number, metallicity: number, tier: Tier): void {
    this.send({ type: 'init', mass, metallicity, tier });
  }

  pause(): void {
    this.send({ type: 'pause' });
  }

  resume(): void {
    this.send({ type: 'resume' });
  }

  setSpeed(stepsPerFrame: number): void {
    this.send({ type: 'setSpeed', stepsPerFrame });
  }

  changeTier(tier: Tier): void {
    this.send({ type: 'changeTier', tier });
  }

  reset(mass: number, metallicity: number, tier: Tier): void {
    this.send({ type: 'reset', mass, metallicity, tier });
  }

  private send(cmd: WorkerCommand): void {
    this.worker.postMessage(cmd);
  }

  private handleMessage(msg: WorkerMessage): void {
    switch (msg.type) {
      case 'stateUpdate':
        this.onStateUpdate?.(msg.state, msg.history);
        break;
      case 'phaseChange':
        this.onPhaseChange?.(msg.phase, msg.age);
        break;
      case 'terminated':
        this.onTerminated?.(msg.endpoint, msg.state, msg.history);
        break;
    }
  }
}
