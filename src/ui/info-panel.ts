import { StellarState, Phase } from '../types';
import { M_sun, L_sun, R_sun, yr, Myr, Gyr } from '../constants';
import { phaseColor } from '../physics/phases';

/**
 * Info panel: displays current stellar properties
 */
export class InfoPanel {
  private phaseEl: HTMLElement;
  private vals: Record<string, HTMLElement> = {};

  constructor() {
    this.phaseEl = document.getElementById('phase-display')!;
    const ids = ['age', 'mass', 'lum', 'rad', 'teff', 'tc', 'rhoc', 'x', 'y'];
    for (const id of ids) {
      this.vals[id] = document.getElementById(`val-${id}`)!;
    }
  }

  update(state: StellarState): void {
    // Phase badge
    this.phaseEl.textContent = state.phase;
    this.phaseEl.style.background = phaseColor(state.phase);
    this.phaseEl.style.color = '#fff';

    // Age
    const ageSec = state.age;
    let ageStr: string;
    if (ageSec < 1e3 * yr) {
      ageStr = `${(ageSec / yr).toFixed(0)} yr`;
    } else if (ageSec < 1e6 * yr) {
      ageStr = `${(ageSec / (1e3 * yr)).toFixed(1)} kyr`;
    } else if (ageSec < 1e9 * yr) {
      ageStr = `${(ageSec / Myr).toFixed(2)} Myr`;
    } else {
      ageStr = `${(ageSec / Gyr).toFixed(3)} Gyr`;
    }
    this.vals['age'].textContent = ageStr;

    // Mass
    this.vals['mass'].textContent = `${(state.mass / M_sun).toFixed(3)} M☉`;

    // Luminosity
    const Lsol = state.luminosity / L_sun;
    this.vals['lum'].textContent = Lsol > 1e3
      ? `${Lsol.toExponential(2)} L☉`
      : `${Lsol.toFixed(3)} L☉`;

    // Radius
    const Rsol = state.radius / R_sun;
    this.vals['rad'].textContent = Rsol > 100
      ? `${Rsol.toExponential(2)} R☉`
      : `${Rsol.toFixed(3)} R☉`;

    // T_eff
    this.vals['teff'].textContent = `${state.T_eff.toFixed(0)} K`;

    // T_central
    this.vals['tc'].textContent = formatSci(state.T_c) + ' K';

    // ρ_central
    this.vals['rhoc'].textContent = formatSci(state.rho_c) + ' g/cm³';

    // Composition
    this.vals['x'].textContent = state.composition.X.toFixed(4);
    this.vals['y'].textContent = state.composition.Y.toFixed(4);
  }
}

function formatSci(val: number): string {
  if (val === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(val)));
  const mantissa = val / Math.pow(10, exp);
  return `${mantissa.toFixed(2)}×10^${exp}`;
}
