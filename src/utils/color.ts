/**
 * Blackbody T_eff → RGB color mapping.
 *
 * Uses Planck spectrum integration approximation for visible color.
 * Based on Charity's algorithm for blackbody colors.
 */
export function teffToRGB(T: number): [number, number, number] {
  // Clamp temperature
  T = Math.max(1000, Math.min(40000, T));

  let r: number, g: number, b: number;

  // Color temperature in hundreds of Kelvin
  const temp = T / 100;

  // Red
  if (temp <= 66) {
    r = 255;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    r = Math.max(0, Math.min(255, r));
  }

  // Green
  if (temp <= 66) {
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    g = Math.max(0, Math.min(255, g));
  } else {
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    g = Math.max(0, Math.min(255, g));
  }

  // Blue
  if (temp >= 66) {
    b = 255;
  } else if (temp <= 19) {
    b = 0;
  } else {
    b = 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
    b = Math.max(0, Math.min(255, b));
  }

  return [Math.round(r), Math.round(g), Math.round(b)];
}

/** Convert T_eff to CSS color string */
export function teffToCSS(T: number): string {
  const [r, g, b] = teffToRGB(T);
  return `rgb(${r},${g},${b})`;
}

/** Convert T_eff to CSS with alpha */
export function teffToCSSAlpha(T: number, alpha: number): string {
  const [r, g, b] = teffToRGB(T);
  return `rgba(${r},${g},${b},${alpha})`;
}
