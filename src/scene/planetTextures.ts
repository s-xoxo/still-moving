import * as THREE from 'three';
import { ValueNoise3D, hexToRgb, mix, type Rgb } from './noise';

export interface PlanetTextureSpec {
  seed: number;
  /** colour ramp by height 0..1 */
  ramp: { at: number; color: number }[];
  noiseScale: number;
  octaves: number;
  /** 0 = none, 1 = strong latitude banding (Venus / gas giants) */
  banding: number;
  /** number of craters to stamp */
  craters: number;
  /** polar cap start |sin(lat)| (1 = none) */
  polarCap: number;
  polarColor?: number;
  size?: number;
}

function sampleRamp(ramp: { at: number; color: Rgb }[], h: number): Rgb {
  if (h <= ramp[0].at) return ramp[0].color;
  for (let i = 1; i < ramp.length; i++) {
    if (h <= ramp[i].at) {
      const t = (h - ramp[i - 1].at) / (ramp[i].at - ramp[i - 1].at);
      return mix(ramp[i - 1].color, ramp[i].color, t);
    }
  }
  return ramp[ramp.length - 1].color;
}

const cache = new Map<number, THREE.CanvasTexture>();

export function planetTexture(spec: PlanetTextureSpec): THREE.CanvasTexture {
  const cached = cache.get(spec.seed);
  if (cached) return cached;
  const W = spec.size ?? 1024, H = W / 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const n = new ValueNoise3D(spec.seed);
  const ramp = spec.ramp.map((r) => ({ at: r.at, color: hexToRgb(r.color) }));
  const polar = hexToRgb(spec.polarColor ?? 0xf2f4f6);

  // Height field
  const height = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    const lat = (0.5 - (j + 0.5) / H) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W) * 2 * Math.PI;
      const x = cl * Math.cos(lon), y = cl * Math.sin(lon), z = sl;
      let h = n.fbm(x * spec.noiseScale + 3, y * spec.noiseScale + 3, z * spec.noiseScale + 3, spec.octaves);
      if (spec.banding > 0) {
        const warp = (n.fbm(x * 2 + 9, y * 2 + 9, z * 2 + 9, 4) - 0.5) * 0.6;
        const band = 0.5 + 0.5 * Math.sin((sl + warp) * 14 + n.noise(x * 4, y * 4, z * 4) * 2);
        h = h * (1 - spec.banding) + band * spec.banding;
      }
      height[j * W + i] = h;
    }
  }

  // Craters: radial bowls with a raised rim, stamped in pixel space (distorted near poles, acceptable).
  const rnd = n.random();
  for (let c = 0; c < spec.craters; c++) {
    const cx = rnd() * W, cy = H * (0.1 + rnd() * 0.8);
    const r = 3 + Math.pow(rnd(), 2.2) * 40;
    const depth = 0.25 + rnd() * 0.25;
    for (let j = Math.max(0, Math.floor(cy - r * 1.3)); j < Math.min(H, cy + r * 1.3); j++) {
      for (let i = Math.floor(cx - r * 1.3); i < cx + r * 1.3; i++) {
        const ii = ((i % W) + W) % W;
        const d = Math.hypot(i - cx, j - cy) / r;
        if (d > 1.3) continue;
        const k = j * W + ii;
        if (d < 0.85) height[k] -= depth * (1 - d * d);
        else if (d < 1.15) height[k] += depth * 0.35 * (1 - Math.abs(d - 1) / 0.15);
      }
    }
  }

  for (let j = 0; j < H; j++) {
    const sl = Math.abs(Math.sin((0.5 - (j + 0.5) / H) * Math.PI));
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const h = Math.max(0, Math.min(1, height[k]));
      let c = sampleRamp(ramp, h);
      if (spec.polarCap < 1) {
        const edge = spec.polarCap + (h - 0.5) * 0.08;
        if (sl > edge) c = mix(c, polar, Math.min(1, (sl - edge) / 0.03));
      }
      const p = k * 4;
      img.data[p] = c[0];
      img.data[p + 1] = c[1];
      img.data[p + 2] = c[2];
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(spec.seed, tex);
  return tex;
}

export const PLANET_SPECS: Record<string, PlanetTextureSpec> = {
  Mercury: {
    seed: 11,
    ramp: [
      { at: 0.0, color: 0x3a3a3c },
      { at: 0.45, color: 0x6b6966 },
      { at: 0.7, color: 0x9a948c },
      { at: 1.0, color: 0xc7c2ba },
    ],
    noiseScale: 6,
    octaves: 5,
    banding: 0,
    craters: 260,
    polarCap: 1,
    size: 768,
  },
  Venus: {
    seed: 22,
    ramp: [
      { at: 0.0, color: 0xa8763a },
      { at: 0.35, color: 0xd8a85a },
      { at: 0.65, color: 0xf1d79a },
      { at: 1.0, color: 0xfff2cc },
    ],
    noiseScale: 3,
    octaves: 5,
    banding: 0.55,
    craters: 0,
    polarCap: 1,
    size: 768,
  },
  Mars: {
    seed: 44,
    ramp: [
      { at: 0.0, color: 0x4a2418 },
      { at: 0.4, color: 0x8a3b22 },
      { at: 0.6, color: 0xc1623a },
      { at: 0.8, color: 0xd98c5a },
      { at: 1.0, color: 0xe8b48a },
    ],
    noiseScale: 3.5,
    octaves: 6,
    banding: 0,
    craters: 70,
    polarCap: 0.9,
    polarColor: 0xf6f3ee,
    size: 768,
  },
};

/** Animated, boiling Sun surface. */
export function sunMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vP; varying vec3 vN;
      void main(){ vP = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec3 vP; varying vec3 vN;
      vec3 hash3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
      float noise(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
        float n = mix(mix(mix(hash3(i).x, hash3(i+vec3(1,0,0)).x, f.x), mix(hash3(i+vec3(0,1,0)).x, hash3(i+vec3(1,1,0)).x, f.x), f.y),
                      mix(mix(hash3(i+vec3(0,0,1)).x, hash3(i+vec3(1,0,1)).x, f.x), mix(hash3(i+vec3(0,1,1)).x, hash3(i+vec3(1,1,1)).x, f.x), f.y), f.z);
        return n; }
      float fbm(vec3 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*noise(p); p *= 2.1; a *= 0.5; } return s; }
      void main(){
        vec3 p = normalize(vP) * 6.0;
        float t = uTime * 0.15;
        float g = fbm(p + vec3(t, -t*0.7, t*0.3));
        float g2 = fbm(p * 2.3 - vec3(t*0.5, t, 0.0));
        float v = g * 0.7 + g2 * 0.3;
        vec3 dark = vec3(0.85, 0.32, 0.05);
        vec3 mid = vec3(1.0, 0.72, 0.25);
        vec3 bright = vec3(1.0, 0.95, 0.75);
        vec3 c = mix(dark, mid, smoothstep(0.35, 0.6, v));
        c = mix(c, bright, smoothstep(0.62, 0.8, v));
        float rim = pow(1.0 - abs(dot(vN, vec3(0.0,0.0,1.0))), 2.0);
        c += vec3(1.0, 0.6, 0.2) * rim * 0.35;
        gl_FragColor = vec4(c * 1.6, 1.0);
      }`,
  });
}
