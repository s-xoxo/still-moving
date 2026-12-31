import * as THREE from 'three';
import { CMB_DIPOLE_GAL, DEG, GALACTIC_OMEGA, GALACTIC_PERIOD_S, GALACTIC_R0_KPC } from '../physics/constants';
import { FRAME_BY_ID } from '../physics/frames';
import { makeStarfield } from './starfield';
import { makeGlow, makeLabel } from './textures';
import { Trail } from './trail';
import { toThree, type FollowTarget, type SpaceView, type ViewContext } from './view';

/** Direction of the CMB dipole in three.js coordinates (galactic X toward the centre, Z = north pole). */
export function cmbDirectionThree(): THREE.Vector3 {
  const l = CMB_DIPOLE_GAL.lDeg * DEG, b = CMB_DIPOLE_GAL.bDeg * DEG;
  return toThree(Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)).normalize();
}

function gaussian(): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Procedural barred-spiral disc. 1 unit = 1 kpc. */
function makeGalaxy(): THREE.Group {
  const g = new THREE.Group();
  const ARM_COUNT = 4;
  const PITCH = 13 * DEG;
  const DISC_N = 42_000;
  const BULGE_N = 7_000;
  const pos = new Float32Array((DISC_N + BULGE_N) * 3);
  const col = new Float32Array((DISC_N + BULGE_N) * 3);
  const c = new THREE.Color();
  let k = 0;
  const put = (x: number, y: number, z: number) => {
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    k++;
  };
  for (let i = 0; i < DISC_N; i++) {
    const r = 1.2 + Math.pow(Math.random(), 0.8) * 14;
    const arm = i % ARM_COUNT;
    const theta = Math.log(r / 1.2) / Math.tan(PITCH) + (arm * 2 * Math.PI) / ARM_COUNT;
    const scatter = gaussian() * (0.18 + 0.03 * r) + (Math.random() < 0.3 ? Math.random() * 2 * Math.PI : 0);
    const a = theta + scatter;
    const z = gaussian() * (0.08 + 0.01 * r);
    const onArm = Math.abs(scatter) < 0.25;
    const hue = onArm ? 0.6 - Math.random() * 0.06 : 0.1 + Math.random() * 0.05;
    c.setHSL(hue, onArm ? 0.5 : 0.35, 0.55 + Math.random() * 0.3);
    put(r * Math.cos(a), z, -r * Math.sin(a));
  }
  for (let i = 0; i < BULGE_N; i++) {
    const r = Math.abs(gaussian()) * 1.4;
    const u = Math.random() * 2 - 1, t = Math.random() * 2 * Math.PI;
    const s = Math.sqrt(1 - u * u);
    c.setHSL(0.09, 0.55, 0.7 + Math.random() * 0.25);
    put(r * s * Math.cos(t), r * u * 0.55, r * s * Math.sin(t));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  g.add(new THREE.Points(geo, mat));
  g.add(makeGlow(0xffd9a0, 6, 0.5));
  return g;
}

/**
 * The Milky Way from above the north galactic pole. 1 unit = 1 kpc. The Sun circles the
 * centre clockwise at 8.2 kpc; its trail shows the (heavily exaggerated) path of the session.
 */
export class GalaxyView implements SpaceView {
  readonly id = 'galaxy' as const;
  readonly scene = new THREE.Scene();
  readonly visualSpanS = GALACTIC_PERIOD_S;
  readonly maxAutoWarp = 1e13;
  readonly cameraHome = { position: new THREE.Vector3(-6, 15, 22), target: new THREE.Vector3(-3, 0, 0) };
  readonly scaleNote = '1 unit = 1 kpc (약 3,262광년) · 태양은 은하 중심에서 8.2 kpc · 나선팔은 절차적 생성';

  private readonly sun: THREE.Group;
  private readonly sunLabel: THREE.Sprite;
  private readonly trail: Trail;
  private readonly cmbArrow: THREE.ArrowHelper;
  private readonly frame = FRAME_BY_ID.galaxy;
  readonly followLabel = '태양계 시점';
  private readonly follow: FollowTarget = { position: new THREE.Vector3(), forward: new THREE.Vector3(), distance: 28 };

  constructor() {
    this.scene.add(makeStarfield(4000, 1400));
    this.scene.add(makeGalaxy());

    const ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 257 }, (_, i) => {
          const a = (i / 256) * 2 * Math.PI;
          return new THREE.Vector3(GALACTIC_R0_KPC * Math.cos(a), 0, -GALACTIC_R0_KPC * Math.sin(a));
        }),
      ),
      new THREE.LineDashedMaterial({ color: this.frame.color, dashSize: 0.3, gapSize: 0.25, transparent: true, opacity: 0.45 }),
    );
    ring.computeLineDistances();
    this.scene.add(ring);

    const gcLabel = makeLabel('은하 중심 (궁수자리 A*)', '#ffd9a0', 0.75);
    gcLabel.position.set(0, 1.2, 0);
    this.scene.add(gcLabel);

    this.sun = new THREE.Group();
    this.sun.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff })),
      makeGlow(this.frame.color, 1.2, 0.9),
    );
    this.scene.add(this.sun);
    this.sunLabel = makeLabel('태양계', this.frame.cssColor, 0.7);
    this.scene.add(this.sunLabel);

    this.cmbArrow = new THREE.ArrowHelper(cmbDirectionThree(), new THREE.Vector3(), 2.2, FRAME_BY_ID.cmb.color, 0.5, 0.25);
    this.scene.add(this.cmbArrow);

    this.trail = new Trail(this.frame.color, 200, 4, 0.8);
    this.scene.add(this.trail.group);
  }

  update(ctx: ViewContext): void {
    // Clockwise seen from the north galactic pole: psi decreases with (scene) time.
    const psiNow = Math.PI - GALACTIC_OMEGA * ctx.sceneElapsedS;
    const R = GALACTIC_R0_KPC;
    this.sun.position.set(R * Math.cos(psiNow), 0, -R * Math.sin(psiNow));
    this.sunLabel.position.copy(this.sun.position).add(new THREE.Vector3(0, 0.9, 0));
    this.cmbArrow.position.copy(this.sun.position);

    const span = Math.min(ctx.sceneElapsedS, GALACTIC_PERIOD_S);
    this.trail.update((f, out) => {
      const psi = psiNow + GALACTIC_OMEGA * span * f;
      out.set(R * Math.cos(psi), 0, -R * Math.sin(psi));
    });

    this.follow.position.copy(this.sun.position);
    // d/dt of (R cos psi, 0, -R sin psi) with psi decreasing: (R sin psi, 0, R cos psi)
    this.follow.forward.set(Math.sin(psiNow), 0, Math.cos(psiNow));
  }

  followTarget(): FollowTarget {
    return this.follow;
  }

  resize(w: number, h: number): void {
    this.trail.setResolution(w, h);
  }
}
