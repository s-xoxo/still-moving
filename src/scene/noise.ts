export type Rgb = [number, number, number];

/** Deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ValueNoise3D {
  private readonly perm = new Uint8Array(512);
  private readonly seed: number;

  constructor(seed: number) {
    this.seed = seed;
    const rnd = mulberry32(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  random(): () => number {
    return mulberry32(this.seed * 7919 + 1);
  }

  private lattice(x: number, y: number, z: number): number {
    const p = this.perm;
    return p[(p[(p[x & 255] + y) & 255] + z) & 255] / 255;
  }

  noise(x: number, y: number, z: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = x - xi, fy = y - yi, fz = z - zi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
    const l = (dx: number, dy: number, dz: number) => this.lattice(xi + dx, yi + dy, zi + dz);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const x00 = lerp(l(0, 0, 0), l(1, 0, 0), u);
    const x10 = lerp(l(0, 1, 0), l(1, 1, 0), u);
    const x01 = lerp(l(0, 0, 1), l(1, 0, 1), u);
    const x11 = lerp(l(0, 1, 1), l(1, 1, 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  }

  fbm(x: number, y: number, z: number, octaves: number): number {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise(x * freq, y * freq, z * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.05;
    }
    return sum / norm;
  }
}

export function hexToRgb(hex: number): Rgb {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
