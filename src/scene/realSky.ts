import * as THREE from 'three';
import skyData from '../data/sky.json';
import { DEG, OBLIQUITY_DEG } from '../physics/constants';
import { makeLabel } from './textures';

/**
 * The real night sky: 5,000+ stars from the HYG catalogue (mag <= 6) with colours from B-V,
 * the 88 IAU constellations (Stellarium "modern" line set) and a soft Milky Way band.
 * Rendered on a far shell so it reads as the backdrop in whichever coordinate frame a view uses.
 */
export type SkyFrame = 'equatorial' | 'ecliptic' | 'galactic';

interface SkyJson {
  magLimit: number;
  /** flat [raDeg, decDeg, mag, ci] */
  stars: number[];
  names: [number, string][];
  constellations: { abbr: string; ko: string; en: string; zodiac: boolean; lines: number[][] }[];
}

const DATA = skyData as SkyJson;

/** Rotation from J2000 equatorial to galactic coordinates (rows = galactic axes). */
const EQ_TO_GAL = new THREE.Matrix3().set(
  -0.0548755604, -0.8734370902, -0.4838350155,
  0.4941094279, -0.44482963, 0.7469822445,
  -0.867666149, -0.1980763734, 0.4559837762,
);

function frameMatrix(frame: SkyFrame): THREE.Matrix3 {
  if (frame === 'equatorial') return new THREE.Matrix3().identity();
  if (frame === 'galactic') return EQ_TO_GAL.clone();
  const e = OBLIQUITY_DEG * DEG;
  // equatorial -> ecliptic: rotate about X by +epsilon
  return new THREE.Matrix3().set(1, 0, 0, 0, Math.cos(e), Math.sin(e), 0, -Math.sin(e), Math.cos(e));
}

/** Frame-space unit vector (X, Y, Z right-handed) mapped to three.js (x, y-up, z). */
function dirThree(raDeg: number, decDeg: number, m: THREE.Matrix3, out = new THREE.Vector3()): THREE.Vector3 {
  const ra = raDeg * DEG, dec = decDeg * DEG;
  out.set(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)).applyMatrix3(m);
  return out.set(out.x, out.z, -out.y);
}

/** Approximate star colour from B-V colour index (black-body look-up). */
function bvToColor(bv: number, out: THREE.Color): THREE.Color {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  let r: number, g: number, b: number;
  if (t < 0.0) { r = 0.62 + 0.4 * (t + 0.4) / 0.4; g = 0.7 + 0.3 * (t + 0.4) / 0.4; b = 1.0; }
  else if (t < 0.4) { r = 1.0; g = 1.0 - 0.1 * (t / 0.4); b = 1.0 - 0.3 * (t / 0.4); }
  else if (t < 1.0) { r = 1.0; g = 0.9 - 0.2 * ((t - 0.4) / 0.6); b = 0.7 - 0.35 * ((t - 0.4) / 0.6); }
  else { r = 1.0; g = 0.7 - 0.25 * ((t - 1.0) / 1.0); b = 0.35 - 0.2 * ((t - 1.0) / 1.0); }
  return out.setRGB(r, g, b);
}

const STAR_VERT = `
  attribute float aSize; attribute vec3 aColor; varying vec3 vColor; varying float vAlpha;
  uniform float uPixelRatio;
  void main(){
    vColor = aColor; vAlpha = clamp(aSize / 3.0, 0.35, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
  }`;
const STAR_FRAG = `
  varying vec3 vColor; varying float vAlpha;
  void main(){
    vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;
    float a = smoothstep(1.0, 0.25, d);
    gl_FragColor = vec4(vColor, a * vAlpha);
  }`;

const MILKYWAY_FRAG = `
  uniform mat3 uToGal; varying vec3 vDir;
  float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
  float noise(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p){ float s = 0.0, a = 0.5; for(int i=0;i<4;i++){ s += a*noise(p); p *= 2.1; a *= 0.5; } return s; }
  void main(){
    vec3 d = normalize(vDir);
    // three (x, y-up, z) -> frame (X, Y, Z) -> galactic
    vec3 g = uToGal * vec3(d.x, -d.z, d.y);
    float b = asin(clamp(g.z, -1.0, 1.0));
    float l = atan(g.y, g.x);
    float toCentre = 0.5 + 0.5 * cos(l);
    float width = 0.10 + 0.06 * toCentre;
    float band = exp(-(b*b) / (2.0 * width * width));
    float cloud = fbm(g * 6.0 + 1.3) * 0.7 + fbm(g * 18.0) * 0.3;
    float dust = smoothstep(0.55, 0.8, fbm(g * 9.0 + 7.0)) * exp(-(b*b) / 0.006) * toCentre;
    float i = band * (0.35 + 0.9 * cloud) * (0.55 + 0.7 * toCentre) * (1.0 - 0.75 * dust);
    vec3 col = mix(vec3(0.5, 0.6, 0.9), vec3(0.85, 0.82, 0.78), toCentre);
    gl_FragColor = vec4(col * i * 0.26, 1.0);
  }`;

export class RealSky {
  readonly group = new THREE.Group();
  readonly constellationGroup = new THREE.Group();
  private readonly starMaterial: THREE.ShaderMaterial;

  constructor(frame: SkyFrame, radius = 1500) {
    const m = frameMatrix(frame);
    const n = DATA.stars.length / 4;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const v = new THREE.Vector3();
    const c = new THREE.Color();
    const dirs: THREE.Vector3[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const ra = DATA.stars[i * 4], dec = DATA.stars[i * 4 + 1], mag = DATA.stars[i * 4 + 2], ci = DATA.stars[i * 4 + 3];
      dirThree(ra, dec, m, v);
      dirs[i] = v.clone();
      pos[i * 3] = v.x * radius; pos[i * 3 + 1] = v.y * radius; pos[i * 3 + 2] = v.z * radius;
      bvToColor(ci, c);
      const bright = Math.pow(10, -0.4 * (mag - 1.0));
      const lum = Math.min(1, 0.22 + bright * 0.5);
      col[i * 3] = c.r * lum; col[i * 3 + 1] = c.g * lum; col[i * 3 + 2] = c.b * lum;
      size[i] = Math.max(1.3, Math.min(9, 1.4 + (6.2 - mag) * 1.05));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const stars = new THREE.Points(geo, this.starMaterial);
    stars.frustumCulled = false;
    stars.renderOrder = -1;

    // Milky Way shell (slightly farther than the stars)
    const mw = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.04, 64, 40),
      new THREE.ShaderMaterial({
        uniforms: { uToGal: { value: EQ_TO_GAL.clone().multiply(m.clone().invert()) } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: MILKYWAY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
      }),
    );
    mw.renderOrder = -2;
    mw.frustumCulled = false;

    // Constellation lines + labels
    const linePos: number[] = [];
    const zodiacPos: number[] = [];
    const labelR = radius * 0.985;
    for (const con of DATA.constellations) {
      const target = con.zodiac ? zodiacPos : linePos;
      const centroid = new THREE.Vector3();
      let count = 0;
      for (const seg of con.lines) {
        for (let k = 0; k < seg.length - 1; k++) {
          const a = dirs[seg[k]], b = dirs[seg[k + 1]];
          target.push(a.x * labelR, a.y * labelR, a.z * labelR, b.x * labelR, b.y * labelR, b.z * labelR);
        }
        for (const idx of seg) { centroid.add(dirs[idx]); count++; }
      }
      if (count === 0) continue;
      centroid.divideScalar(count).normalize();
      const label = makeLabel(`${con.ko}자리`, con.zodiac ? 'rgba(255,214,150,0.85)' : 'rgba(170,190,225,0.7)', radius * 0.02);
      label.position.copy(centroid).multiplyScalar(labelR);
      this.constellationGroup.add(label);
    }
    const mkLines = (arr: number[], color: number, opacity: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      l.frustumCulled = false;
      l.renderOrder = -1;
      return l;
    };
    this.constellationGroup.add(mkLines(linePos, 0x6f86b8, 0.28), mkLines(zodiacPos, 0xd9b07a, 0.42));

    // Bright star names
    for (const [idx, name] of DATA.names) {
      if (DATA.stars[idx * 4 + 2] > 1.6) continue;
      const l = makeLabel(name, 'rgba(230,236,250,0.7)', radius * 0.013);
      l.position.copy(dirs[idx]).multiplyScalar(labelR).add(new THREE.Vector3(0, radius * 0.014, 0));
      this.constellationGroup.add(l);
    }

    this.group.add(mw, stars, this.constellationGroup);
  }

  set constellationsVisible(v: boolean) {
    this.constellationGroup.visible = v;
  }

  get constellationsVisible(): boolean {
    return this.constellationGroup.visible;
  }
}
