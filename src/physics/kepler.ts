import { AU_KM, DEG, GM_SUN, J2000_JD, TWO_PI } from './constants';

/**
 * Keplerian orbital elements referred to the mean ecliptic and equinox of J2000,
 * with linear rates per Julian century. Valid 1800 AD - 2050 AD.
 * Source: E. M. Standish, "Keplerian Elements for Approximate Positions of the Major Planets" (JPL).
 */
export interface KeplerElements {
  name: string;
  nameKo: string;
  a: number; // semi-major axis, AU
  e: number; // eccentricity
  I: number; // inclination, deg
  L: number; // mean longitude, deg
  wbar: number; // longitude of perihelion, deg
  Omega: number; // longitude of ascending node, deg
  da: number;
  de: number;
  dI: number;
  dL: number;
  dwbar: number;
  dOmega: number;
  color: number;
  /** display radius in scene units (not to scale) */
  displayRadius: number;
}

export const PLANETS: readonly KeplerElements[] = [
  {
    name: 'Mercury', nameKo: '수성',
    a: 0.38709927, e: 0.20563593, I: 7.00497902, L: 252.2503235, wbar: 77.45779628, Omega: 48.33076593,
    da: 0.00000037, de: 0.00001906, dI: -0.00594749, dL: 149472.67411175, dwbar: 0.16047689, dOmega: -0.12534081,
    color: 0xb8b0a8, displayRadius: 0.07,
  },
  {
    name: 'Venus', nameKo: '금성',
    a: 0.72333566, e: 0.00677672, I: 3.39467605, L: 181.9790995, wbar: 131.60246718, Omega: 76.67984255,
    da: 0.0000039, de: -0.00004107, dI: -0.0007889, dL: 58517.81538729, dwbar: 0.00268329, dOmega: -0.27769418,
    color: 0xe8c98a, displayRadius: 0.1,
  },
  {
    name: 'Earth', nameKo: '지구',
    a: 1.00000261, e: 0.01671123, I: -0.00001531, L: 100.46457166, wbar: 102.93768193, Omega: 0.0,
    da: 0.00000562, de: -0.00004392, dI: -0.01294668, dL: 35999.37244981, dwbar: 0.32327364, dOmega: 0.0,
    color: 0x4fa3ff, displayRadius: 0.11,
  },
  {
    name: 'Mars', nameKo: '화성',
    a: 1.52371034, e: 0.0933941, I: 1.84969142, L: -4.55343205, wbar: -23.94362959, Omega: 49.55953891,
    da: 0.00001847, de: 0.00007882, dI: -0.00813131, dL: 19140.30268499, dwbar: 0.44441088, dOmega: -0.29257343,
    color: 0xe07a4f, displayRadius: 0.08,
  },
];

export const EARTH: KeplerElements = PLANETS[2];

export function julianDate(date: Date): number {
  return date.getTime() / 86_400_000 + 2_440_587.5;
}

export function julianCenturies(date: Date): number {
  return (julianDate(date) - J2000_JD) / 36_525;
}

/** Solve Kepler's equation M = E - e sin E for E (radians) by Newton iteration. */
export function solveKepler(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 50; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-13) break;
  }
  return E;
}

export interface HeliocentricState {
  /** heliocentric ecliptic J2000 coordinates, AU */
  x: number;
  y: number;
  z: number;
  /** distance from the Sun, AU */
  r: number;
  /** instantaneous orbital speed, km/s (vis-viva) */
  speedKms: number;
  /** semi-major axis at epoch, AU */
  a: number;
  e: number;
  /** orbital period, seconds */
  periodS: number;
  /** true anomaly, radians */
  nu: number;
}

export function wrapPi(angle: number): number {
  return ((((angle + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
}

export function heliocentricState(el: KeplerElements, date: Date): HeliocentricState {
  const T = julianCenturies(date);
  const a = el.a + el.da * T;
  const e = el.e + el.de * T;
  const I = (el.I + el.dI * T) * DEG;
  const L = (el.L + el.dL * T) * DEG;
  const wbar = (el.wbar + el.dwbar * T) * DEG;
  const Om = (el.Omega + el.dOmega * T) * DEG;

  const w = wbar - Om;
  const M = wrapPi(L - wbar);
  const E = solveKepler(M, e);

  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const r = Math.hypot(xp, yp);
  const nu = Math.atan2(yp, xp);

  const cw = Math.cos(w), sw = Math.sin(w);
  const cO = Math.cos(Om), sO = Math.sin(Om);
  const ci = Math.cos(I), si = Math.sin(I);

  const x = (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp;
  const y = (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp;
  const z = sw * si * xp + cw * si * yp;

  const rKm = r * AU_KM;
  const aKm = a * AU_KM;
  const speedKms = Math.sqrt(GM_SUN * (2 / rKm - 1 / aKm));
  const periodS = TWO_PI * Math.sqrt((aKm * aKm * aKm) / GM_SUN);

  return { x, y, z, r, speedKms, a, e, periodS, nu };
}

/** Greenwich Mean Sidereal Time in radians (IAU 1982 linear approximation). */
export function gmstRad(date: Date): number {
  const d = julianDate(date) - J2000_JD;
  const deg = 280.460_618_37 + 360.985_647_366_29 * d;
  return ((deg % 360) + 360) % 360 * DEG;
}
