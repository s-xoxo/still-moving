import * as THREE from 'three';
import { CMB_V_KMS, EARTH_EQ_RADIUS_KM } from '../physics/constants';
import { FRAME_BY_ID } from '../physics/frames';
import { cmbDirectionThree } from './galaxyView';
import { Earth } from './earth';
import { RealSky } from './realSky';
import { makeGlow, makeLabel } from './textures';
import { Trail } from './trail';
import type { SpaceView, ViewContext } from './view';

/** km per scene unit */
const KM_PER_UNIT = 10_000;
const FIELD_HALF = 40;
const DIPOLE_RADIUS = 600;

/**
 * Earth drifting through the cosmic microwave background at TRUE scale:
 * 1 unit = 10,000 km, Earth diameter ≈ 1.27 units, 370 km/s ≈ 0.037 units/s.
 * The sky is tinted by the real CMB dipole (blue-shifted ahead, red-shifted behind).
 */
export class CmbView implements SpaceView {
  readonly id = 'cmb' as const;
  readonly scene = new THREE.Scene();
  readonly visualSpanS = (FIELD_HALF * KM_PER_UNIT) / CMB_V_KMS;
  readonly maxAutoWarp = 1e3;
  readonly cameraHome: { position: THREE.Vector3; target: THREE.Vector3 };
  readonly scaleNote = '실제 비율: 1 unit = 10,000 km, 지구 지름 ≈ 1.27 unit · 하늘 색은 CMB 쌍극자(앞쪽 청색편이, 뒤쪽 적색편이)';

  private readonly dir = cmbDirectionThree();
  private readonly particles: THREE.Points;
  private readonly particlePos: Float32Array;
  private readonly trail: Trail;
  private readonly earth: Earth;
  private spin = 0;
  private readonly frame = FRAME_BY_ID.cmb;
  readonly sky: RealSky;

  constructor() {
    this.sky = new RealSky('galactic', 500);
    this.scene.add(this.sky.group);
    this.scene.add(new THREE.AmbientLight(0x8899bb, 0.7));
    const side = new THREE.Vector3().crossVectors(this.dir, new THREE.Vector3(0, 1, 0)).normalize();
    this.cameraHome = {
      position: side.clone().multiplyScalar(9).add(new THREE.Vector3(0, 3.5, 0)).sub(this.dir.clone().multiplyScalar(4)),
      target: new THREE.Vector3(0, 0, 0),
    };
    const light = new THREE.DirectionalLight(0xfff0dd, 2.4);
    light.position.copy(this.cameraHome.position).add(new THREE.Vector3(0, 6, 0)).add(side.clone().multiplyScalar(-3));
    this.scene.add(light);

    // Dipole sky
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uDir: { value: this.dir } },
      vertexShader: `varying vec3 vN; void main(){ vN = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uDir; varying vec3 vN;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
        void main(){
          float d = dot(normalize(vN), uDir);
          vec3 hot = vec3(0.18, 0.32, 0.75);
          vec3 cold = vec3(0.62, 0.17, 0.22);
          vec3 c = mix(cold, hot, 0.5 + 0.5 * d);
          float grain = hash(floor(vN * 220.0)) * 0.05 + hash(floor(vN * 60.0 + 3.0)) * 0.03;
          gl_FragColor = vec4(c * (0.2 + grain), 1.0);
        }`,
    });
    const dipole = new THREE.Mesh(new THREE.SphereGeometry(DIPOLE_RADIUS, 48, 32), skyMat);
    dipole.renderOrder = -3;
    dipole.frustumCulled = false;
    this.scene.add(dipole);

    // Earth, true scale
    const r = EARTH_EQ_RADIUS_KM / KM_PER_UNIT;
    this.earth = new Earth({ radius: r, segments: 96 });
    this.earth.setSunDirection(light.position);
    this.scene.add(this.earth.group);
    const label = makeLabel('지구 (실제 크기)', this.frame.cssColor, 0.42);
    label.position.set(0, r + 0.5, 0);
    this.scene.add(label);

    const arrow = new THREE.ArrowHelper(this.dir, this.dir.clone().multiplyScalar(r + 0.1), 2.0, this.frame.color, 0.45, 0.22);
    this.scene.add(arrow);
    const arrowLabel = makeLabel('CMB 기준 운동 방향 (l 264°, b 48°)', this.frame.cssColor, 0.3);
    arrowLabel.position.copy(this.dir).multiplyScalar(r + 2.6);
    this.scene.add(arrowLabel);

    // Background "photon" field streaming past
    const N = 5000;
    this.particlePos = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) this.particlePos[i] = (Math.random() * 2 - 1) * FIELD_HALF;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
    this.particles = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd0d8, size: 0.06, transparent: true, opacity: 0.6, depthWrite: false }));
    this.scene.add(this.particles, makeGlow(this.frame.color, 3.2, 0.25));

    this.trail = new Trail(this.frame.color, 64, 4, 0.5);
    this.scene.add(this.trail.group);
  }

  update(ctx: ViewContext): void {
    this.spin += ctx.dtS * 0.05 * Math.min(ctx.warp, 40);
    this.earth.setSpin(this.spin);

    // Field drifts backward relative to Earth at the (exaggerated) true speed.
    const stepUnits = Math.min((CMB_V_KMS * ctx.warp * ctx.dtS) / KM_PER_UNIT, FIELD_HALF);
    const p = this.particlePos;
    const dx = -this.dir.x * stepUnits, dy = -this.dir.y * stepUnits, dz = -this.dir.z * stepUnits;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += dx; p[i + 1] += dy; p[i + 2] += dz;
      for (let j = 0; j < 3; j++) {
        if (p[i + j] > FIELD_HALF) p[i + j] -= 2 * FIELD_HALF;
        else if (p[i + j] < -FIELD_HALF) p[i + j] += 2 * FIELD_HALF;
      }
    }
    (this.particles.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    const lengthUnits = (CMB_V_KMS * ctx.sceneElapsedS) / KM_PER_UNIT;
    this.trail.update((f, out) => {
      out.copy(this.dir).multiplyScalar(-lengthUnits * f);
    });
  }

  resize(w: number, h: number): void {
    this.trail.setResolution(w, h);
  }
}
