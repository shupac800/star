import { WorkerCommand, WorkerMessage, Tier, Phase } from '../types';
import { SimulationEngine, registerPolytropicModel, registerHenyeyModel } from './simulation-engine';
import { PolytropicModel } from '../physics/tier2/polytropic-model';
import { HenyeyModel } from '../physics/tier3/henyey-model';

// Register higher-tier models
registerPolytropicModel(() => new PolytropicModel());
registerHenyeyModel(() => new HenyeyModel());

const engine = new SimulationEngine();
let running = false;
let stepsPerFrame = 10;
let animFrameId: number | null = null;

function postMsg(msg: WorkerMessage) {
  (self as unknown as Worker).postMessage(msg);
}

function runLoop() {
  if (!running) return;

  const steps = Math.max(1, stepsPerFrame);
  for (let i = 0; i < steps; i++) {
    const result = engine.step();

    if (result.phaseChanged) {
      postMsg({ type: 'phaseChange', phase: result.phaseChanged, age: result.state.age });
    }

    if (result.terminated) {
      running = false;
      const endpoint = result.state.phase === Phase.WHITE_DWARF ? 'White Dwarf'
        : result.state.phase === Phase.NEUTRON_STAR ? 'Neutron Star'
        : 'Black Hole';
      postMsg({
        type: 'terminated',
        endpoint: endpoint as any,
        state: result.state,
        history: result.history,
      });
      return;
    }
  }

  // Post state update
  const state = engine.getState();
  const history = engine.getHistory();
  postMsg({ type: 'stateUpdate', state, history });

  // Schedule next frame
  animFrameId = setTimeout(runLoop, 16) as unknown as number; // ~60fps
}

self.onmessage = (e: MessageEvent<WorkerCommand>) => {
  const cmd = e.data;

  switch (cmd.type) {
    case 'init':
    case 'reset':
      running = false;
      if (animFrameId !== null) {
        clearTimeout(animFrameId as unknown as number);
        animFrameId = null;
      }
      engine.init(cmd.mass, cmd.metallicity, cmd.tier);
      // Send initial state
      postMsg({ type: 'stateUpdate', state: engine.getState(), history: engine.getHistory() });
      break;

    case 'pause':
      running = false;
      if (animFrameId !== null) {
        clearTimeout(animFrameId as unknown as number);
        animFrameId = null;
      }
      break;

    case 'resume':
      if (!running && !engine.isTerminated()) {
        running = true;
        runLoop();
      }
      break;

    case 'setSpeed':
      stepsPerFrame = cmd.stepsPerFrame;
      break;

    case 'changeTier':
      engine.changeTier(cmd.tier);
      postMsg({ type: 'stateUpdate', state: engine.getState(), history: engine.getHistory() });
      break;
  }
};
