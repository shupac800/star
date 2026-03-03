import { HistoryPoint, Phase } from '../types';
import { phaseColor } from '../physics/phases';

/**
 * HR Diagram: log L vs log T_eff (T_eff reversed per convention)
 */
export class HRDiagram {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  // Axis ranges
  private logTmin = 3.3;   // ~2000K
  private logTmax = 5.0;   // ~100000K
  private logLmin = -4;
  private logLmax = 7;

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
    const pad = { top: 30, right: 20, bottom: 40, left: 55 };

    // Clear
    ctx.fillStyle = '#0d0d20';
    ctx.fillRect(0, 0, W, H);

    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Auto-scale if needed
    if (history.length > 0) {
      const logTs = history.map(h => h.logTeff);
      const logLs = history.map(h => h.logL);
      const tMin = Math.min(...logTs) - 0.1;
      const tMax = Math.max(...logTs) + 0.1;
      const lMin = Math.min(...logLs) - 0.5;
      const lMax = Math.max(...logLs) + 0.5;
      this.logTmin = Math.min(this.logTmin, tMin);
      this.logTmax = Math.max(this.logTmax, tMax);
      this.logLmin = Math.min(this.logLmin, lMin);
      this.logLmax = Math.max(this.logLmax, lMax);
    }

    // Coordinate mapping (T_eff axis reversed!)
    const xOf = (logT: number) => pad.left + plotW * (1 - (logT - this.logTmin) / (this.logTmax - this.logTmin));
    const yOf = (logL: number) => pad.top + plotH * (1 - (logL - this.logLmin) / (this.logLmax - this.logLmin));

    // Grid lines
    ctx.strokeStyle = '#1a1a30';
    ctx.lineWidth = 0.5;
    for (let t = Math.ceil(this.logTmin * 10) / 10; t <= this.logTmax; t += 0.2) {
      const x = xOf(t);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
    }
    for (let l = Math.ceil(this.logLmin); l <= this.logLmax; l += 1) {
      const y = yOf(l);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();

    // Labels
    ctx.fillStyle = '#888';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';

    // T_eff axis labels (reversed)
    for (let t = Math.ceil(this.logTmin * 5) / 5; t <= this.logTmax; t += 0.4) {
      const x = xOf(t);
      ctx.fillText(t.toFixed(1), x, pad.top + plotH + 15);
    }
    ctx.fillText('log T_eff (K)', pad.left + plotW / 2, pad.top + plotH + 32);

    // L axis labels
    ctx.textAlign = 'right';
    for (let l = Math.ceil(this.logLmin); l <= this.logLmax; l += 1) {
      const y = yOf(l);
      ctx.fillText(l.toString(), pad.left - 5, y + 4);
    }
    ctx.save();
    ctx.translate(12, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('log L/L☉', 0, 0);
    ctx.restore();

    // Plot track
    if (history.length < 2) return;

    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      const x = xOf(h.logTeff);
      const y = yOf(h.logL);

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.strokeStyle = phaseColor(h.phase);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y);
      }
    }

    // Current position dot
    const last = history[history.length - 1];
    const lx = xOf(last.logTeff);
    const ly = yOf(last.logL);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fill();

    // ZAMS point
    const first = history[0];
    ctx.fillStyle = '#4488ff';
    ctx.beginPath();
    ctx.arc(xOf(first.logTeff), yOf(first.logL), 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
