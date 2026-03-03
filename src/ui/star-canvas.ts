import { StellarState, Phase } from '../types';
import { R_sun } from '../constants';
import { teffToRGB, teffToCSSAlpha } from '../utils/color';

/**
 * Star visualization canvas — animated circle with size ∝ R and color ∝ T_eff
 */
export class StarCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private animTime = 0;

  constructor(canvasId: string) {
    this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
  }

  render(state: StellarState): void {
    const canvas = this.canvas;
    const ctx = this.ctx;

    // Handle DPI
    const rect = canvas.parentElement!.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;

    // Clear
    ctx.fillStyle = '#0d0d20';
    ctx.fillRect(0, 0, W, H);

    // Star size mapping: log scale, normalized
    const Rsol = state.radius / R_sun;
    // Map radius to visual size: use log scale for huge range
    const logR = Math.log10(Math.max(Rsol, 0.01));
    // Map log R from [-2, 3] to [5, min(W,H)*0.4]
    const minPx = 5;
    const maxPx = Math.min(W, H) * 0.4;
    const frac = (logR + 2) / 5; // -2 to 3 maps to 0..1
    const starRadius = minPx + (maxPx - minPx) * Math.max(0, Math.min(1, frac));

    const cx = W / 2;
    const cy = H / 2;

    // Star color from T_eff
    const [r, g, b] = teffToRGB(state.T_eff);

    // Glow effect
    this.animTime += 0.02;
    const pulse = 1.0 + 0.02 * Math.sin(this.animTime * 2);
    const glowRadius = starRadius * pulse;

    // Outer glow
    const glowGrad = ctx.createRadialGradient(cx, cy, glowRadius * 0.5, cx, cy, glowRadius * 2.5);
    glowGrad.addColorStop(0, `rgba(${r},${g},${b},0.3)`);
    glowGrad.addColorStop(0.5, `rgba(${r},${g},${b},0.08)`);
    glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, W, H);

    // Star body
    const bodyGrad = ctx.createRadialGradient(cx - glowRadius * 0.2, cy - glowRadius * 0.2, 0, cx, cy, glowRadius);
    bodyGrad.addColorStop(0, `rgba(${Math.min(255, r + 60)},${Math.min(255, g + 60)},${Math.min(255, b + 60)},1)`);
    bodyGrad.addColorStop(0.7, `rgba(${r},${g},${b},1)`);
    bodyGrad.addColorStop(1, `rgba(${Math.floor(r * 0.6)},${Math.floor(g * 0.6)},${Math.floor(b * 0.6)},1)`);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Black hole special rendering
    if (state.phase === Phase.BLACK_HOLE) {
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius * 0.8, 0, Math.PI * 2);
      ctx.fill();
      // Accretion ring
      ctx.strokeStyle = 'rgba(255,200,100,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, glowRadius * 1.2, glowRadius * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Supernova flash
    if (state.phase === Phase.SUPERNOVA) {
      const flashAlpha = 0.5 + 0.5 * Math.sin(this.animTime * 10);
      ctx.fillStyle = `rgba(255,255,255,${flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
}
