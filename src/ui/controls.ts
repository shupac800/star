import { Tier } from '../types';

export interface ControlCallbacks {
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onMassChange: (mass: number) => void;
  onMetallicityChange: (z: number) => void;
  onTierChange: (tier: Tier) => void;
  onSpeedChange: (stepsPerFrame: number) => void;
}

/**
 * UI controls: sliders, buttons, selectors
 */
export class Controls {
  private massSlider: HTMLInputElement;
  private zSlider: HTMLInputElement;
  private tierSelect: HTMLSelectElement;
  private speedSlider: HTMLInputElement;
  private massValue: HTMLElement;
  private zValue: HTMLElement;
  private speedValue: HTMLElement;
  private btnStart: HTMLButtonElement;
  private btnPause: HTMLButtonElement;
  private btnReset: HTMLButtonElement;

  constructor(callbacks: ControlCallbacks) {
    this.massSlider = document.getElementById('mass-slider') as HTMLInputElement;
    this.zSlider = document.getElementById('z-slider') as HTMLInputElement;
    this.tierSelect = document.getElementById('tier-select') as HTMLSelectElement;
    this.speedSlider = document.getElementById('speed-slider') as HTMLInputElement;
    this.massValue = document.getElementById('mass-value')!;
    this.zValue = document.getElementById('z-value')!;
    this.speedValue = document.getElementById('speed-value')!;
    this.btnStart = document.getElementById('btn-start') as HTMLButtonElement;
    this.btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
    this.btnReset = document.getElementById('btn-reset') as HTMLButtonElement;

    // Mass slider: logarithmic mapping
    this.massSlider.addEventListener('input', () => {
      const val = parseFloat(this.massSlider.value);
      // Use log scale: slider value 0.1-100 maps linearly to 0.1-100
      this.massValue.textContent = `${val.toFixed(1)} M☉`;
      callbacks.onMassChange(val);
    });

    this.zSlider.addEventListener('input', () => {
      const val = parseFloat(this.zSlider.value);
      this.zValue.textContent = `Z = ${val.toFixed(4)}`;
      callbacks.onMetallicityChange(val);
    });

    this.tierSelect.addEventListener('change', () => {
      callbacks.onTierChange(parseInt(this.tierSelect.value) as Tier);
    });

    this.speedSlider.addEventListener('input', () => {
      const val = parseInt(this.speedSlider.value);
      this.speedValue.textContent = `${val}×`;
      callbacks.onSpeedChange(val);
    });

    this.btnStart.addEventListener('click', () => callbacks.onStart());
    this.btnPause.addEventListener('click', () => callbacks.onPause());
    this.btnReset.addEventListener('click', () => callbacks.onReset());
  }

  getMass(): number {
    return parseFloat(this.massSlider.value);
  }

  getMetallicity(): number {
    return parseFloat(this.zSlider.value);
  }

  getTier(): Tier {
    return parseInt(this.tierSelect.value) as Tier;
  }

  getSpeed(): number {
    return parseInt(this.speedSlider.value);
  }
}
