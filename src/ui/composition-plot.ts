import { HistoryPoint } from '../types';

/**
 * Composition plot: stacked area chart of mass fractions vs time
 */
export class CompositionPlot {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  private colors: Record<string, string> = {
    X: '#4488ff',
    Y: '#ffcc44',
    X_C: '#44cc44',
    X_O: '#cc44cc',
    X_Ne: '#44cccc',
    X_Si: '#cc8844',
    X_Fe: '#cc4444',
  };

  private labels: Record<string, string> = {
    X: 'H',
    Y: 'He',
    X_C: 'C',
    X_O: 'O',
    X_Ne: 'Ne',
    X_Si: 'Si',
    X_Fe: 'Fe',
  };

  constructor(canvasId: string) {
    this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
  }

  render(history: HistoryPoint[]): void {
    const canvas = this.canvas;
    const ctx = this.ctx;

    const rect = canvas.parentElement!.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const pad = { top: 30, right: 70, bottom: 40, left: 55 };

    ctx.fillStyle = '#0d0d20';
    ctx.fillRect(0, 0, W, H);

    if (history.length < 2) return;

    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Time axis: log scale
    const ages = history.map(h => h.age);
    const minAge = Math.max(ages[0], 1e10); // at least ~300yr in seconds
    const maxAge = ages[ages.length - 1];
    if (maxAge <= minAge) return;

    const logAgeMin = Math.log10(minAge);
    const logAgeMax = Math.log10(maxAge);

    const xOf = (age: number) => {
      const logA = Math.log10(Math.max(age, minAge));
      return pad.left + plotW * (logA - logAgeMin) / (logAgeMax - logAgeMin);
    };
    const yOf = (frac: number) => pad.top + plotH * (1 - frac);

    // Species keys in stacking order (bottom to top)
    const keys: (keyof HistoryPoint)[] = ['X_Fe', 'X_Si', 'X_Ne', 'X_O', 'X_C', 'Y', 'X'];

    // Draw stacked areas
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k] as string;
      ctx.fillStyle = this.colors[key] || '#888';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();

      // Top edge
      for (let i = 0; i < history.length; i++) {
        const h = history[i];
        let cumulative = 0;
        for (let j = 0; j <= k; j++) {
          cumulative += (h as any)[keys[j]] as number;
        }
        const x = xOf(h.age);
        const y = yOf(cumulative);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      // Bottom edge (reverse)
      for (let i = history.length - 1; i >= 0; i--) {
        const h = history[i];
        let cumulative = 0;
        for (let j = 0; j < k; j++) {
          cumulative += (h as any)[keys[j]] as number;
        }
        const x = xOf(h.age);
        const y = yOf(cumulative);
        ctx.lineTo(x, y);
      }

      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;

    // Axes
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();

    // X axis labels (log age in years)
    ctx.fillStyle = '#888';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    const logYrMin = logAgeMin - Math.log10(3.1557e7);
    const logYrMax = logAgeMax - Math.log10(3.1557e7);
    for (let logYr = Math.ceil(logYrMin); logYr <= logYrMax; logYr += 1) {
      const age = Math.pow(10, logYr) * 3.1557e7;
      const x = xOf(age);
      if (x >= pad.left && x <= pad.left + plotW) {
        ctx.fillText(`10^${logYr}`, x, pad.top + plotH + 15);
      }
    }
    ctx.fillText('Age (yr)', pad.left + plotW / 2, pad.top + plotH + 32);

    // Y axis labels
    ctx.textAlign = 'right';
    for (let f = 0; f <= 1; f += 0.2) {
      const y = yOf(f);
      ctx.fillText(f.toFixed(1), pad.left - 5, y + 4);
    }

    // Legend
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    let ly = pad.top + 5;
    for (let k = keys.length - 1; k >= 0; k--) {
      const key = keys[k] as string;
      ctx.fillStyle = this.colors[key] || '#888';
      ctx.fillRect(W - pad.right + 8, ly, 10, 10);
      ctx.fillStyle = '#aaa';
      ctx.fillText(this.labels[key] || key, W - pad.right + 22, ly + 9);
      ly += 14;
    }
  }
}
