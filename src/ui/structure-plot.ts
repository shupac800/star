import { StellarState, ShellProfile } from '../types';
import { M_sun, R_sun } from '../constants';

/**
 * Internal structure plot: profiles of ρ(r), T(r), P(r), L(r)
 * Available for Tier 2 and Tier 3 only.
 */
export class StructurePlot {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvasId: string) {
    this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
  }

  render(state: StellarState): void {
    const canvas = this.canvas;
    const ctx = this.ctx;

    const rect = canvas.parentElement!.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;

    ctx.fillStyle = '#0d0d20';
    ctx.fillRect(0, 0, W, H);

    const profiles = state.profiles;
    if (!profiles || profiles.length < 2) {
      ctx.fillStyle = '#555';
      ctx.font = '14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Internal structure profiles available in Tier 2 and Tier 3', W / 2, H / 2);
      return;
    }

    const pad = { top: 30, right: 20, bottom: 40, left: 55 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // X axis: normalized mass coordinate m/M
    const totalMass = state.mass;
    const xOf = (m: number) => pad.left + plotW * (m / totalMass);

    // Plot 4 quantities, each normalized to [0,1] by their max
    const quantities = [
      { key: 'rho' as const, label: 'ρ', color: '#ff6644', unit: 'g/cm³' },
      { key: 'T' as const, label: 'T', color: '#ffcc44', unit: 'K' },
      { key: 'P' as const, label: 'P', color: '#4488ff', unit: 'dyn/cm²' },
      { key: 'L' as const, label: 'L', color: '#44cc44', unit: 'erg/s' },
    ];

    for (const q of quantities) {
      const vals = profiles.map(p => p[q.key]);
      const maxVal = Math.max(...vals);
      if (maxVal <= 0) continue;

      ctx.strokeStyle = q.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < profiles.length; i++) {
        const x = xOf(profiles[i].m);
        const y = pad.top + plotH * (1 - vals[i] / maxVal);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Mark convective zones
      ctx.fillStyle = q.color;
      ctx.globalAlpha = 0.15;
      for (let i = 0; i < profiles.length - 1; i++) {
        if (profiles[i].isConvective) {
          const x1 = xOf(profiles[i].m);
          const x2 = xOf(profiles[i + 1].m);
          ctx.fillRect(x1, pad.top, x2 - x1, plotH);
        }
      }
      ctx.globalAlpha = 1.0;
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
    ctx.fillText('m / M', pad.left + plotW / 2, pad.top + plotH + 30);

    // Legend
    ctx.textAlign = 'left';
    ctx.font = '10px monospace';
    let lx = pad.left + 10;
    for (const q of quantities) {
      ctx.fillStyle = q.color;
      ctx.fillRect(lx, pad.top + 5, 10, 10);
      ctx.fillStyle = '#aaa';
      ctx.fillText(q.label, lx + 14, pad.top + 14);
      lx += 50;
    }
  }
}
