import { StellarState, HistoryPoint, Phase, Endpoint, Tier } from './types';
import { WorkerBridge } from './ui/worker-bridge';
import { Controls } from './ui/controls';
import { InfoPanel } from './ui/info-panel';
import { StarCanvas } from './ui/star-canvas';
import { HRDiagram } from './ui/hr-diagram';
import { CompositionPlot } from './ui/composition-plot';
import { StructurePlot } from './ui/structure-plot';

// State
let currentState: StellarState | null = null;
let currentHistory: HistoryPoint[] = [];
let running = false;

// Worker bridge
const bridge = new WorkerBridge();

// UI components
const infoPanel = new InfoPanel();
const starCanvas = new StarCanvas('star-canvas');
const hrDiagram = new HRDiagram('hr-canvas');
const compositionPlot = new CompositionPlot('comp-canvas');
const structurePlot = new StructurePlot('struct-canvas');

// Controls
const controls = new Controls({
  onStart() {
    if (!currentState) {
      bridge.init(controls.getMass(), controls.getMetallicity(), controls.getTier());
    }
    bridge.resume();
    running = true;
  },
  onPause() {
    bridge.pause();
    running = false;
  },
  onReset() {
    bridge.reset(controls.getMass(), controls.getMetallicity(), controls.getTier());
    running = false;
  },
  onMassChange(_mass: number) {
    // Mass change only takes effect on reset
  },
  onMetallicityChange(_z: number) {
    // Metallicity change only takes effect on reset
  },
  onTierChange(tier: Tier) {
    bridge.changeTier(tier);
  },
  onSpeedChange(stepsPerFrame: number) {
    bridge.setSpeed(stepsPerFrame);
  },
});

// Worker callbacks
bridge.setCallbacks(
  // State update
  (state: StellarState, history: HistoryPoint[]) => {
    currentState = state;
    currentHistory = history;
  },
  // Phase change
  (phase: Phase, _age: number) => {
    console.log(`Phase change: ${phase}`);
  },
  // Terminated
  (endpoint: Endpoint, state: StellarState, history: HistoryPoint[]) => {
    currentState = state;
    currentHistory = history;
    running = false;
    console.log(`Star terminated: ${endpoint}`);
  },
);

// Render loop
function renderLoop() {
  if (currentState) {
    infoPanel.update(currentState);
    starCanvas.render(currentState);
    structurePlot.render(currentState);
  }
  if (currentHistory.length > 0) {
    hrDiagram.render(currentHistory);
    compositionPlot.render(currentHistory);
  }
  requestAnimationFrame(renderLoop);
}

// Initialize with default values
bridge.init(controls.getMass(), controls.getMetallicity(), controls.getTier());
requestAnimationFrame(renderLoop);
