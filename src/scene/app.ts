import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { FrameId } from '../physics/frames';
import { pickExaggeration } from '../physics/format';
import type { MotionTracker } from '../physics/tracker';
import { CmbView } from './cmbView';
import { GalaxyView } from './galaxyView';
import { OrbitView } from './orbitView';
import { RotationView } from './rotationView';
import type { SpaceView } from './view';

const TRANSITION_MS = 1100;

/** 'auto' picks a power of ten per view so the trail stays visible; a number is a fixed warp. */
export type WarpMode = 'auto' | number;

interface Transition {
  from: THREE.Vector3;
  to: THREE.Vector3;
  fromT: THREE.Vector3;
  toT: THREE.Vector3;
  start: number;
}

export class SpaceApp {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly views: Record<FrameId, SpaceView>;
  private activeId: FrameId = 'orbit';
  private transition: Transition | null = null;
  private lastFrameMs = performance.now();
  private readonly sceneElapsed: Record<FrameId, number> = { rotation: 0, orbit: 0, galaxy: 0, cmb: 0 };
  /** Camera offset from the followed body, expressed in its (forward, up, side) basis. */
  private readonly followOffset = new THREE.Vector3();
  private followArmed = false;
  private _constellations = true;

  warpMode: WarpMode = 'auto';
  /** Warp currently applied to the active view. */
  warp = 1;
  following = false;

  constructor(canvas: HTMLCanvasElement, private readonly tracker: MotionTracker) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 4000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.2;
    this.controls.maxDistance = 400;

    this.views = {
      rotation: new RotationView(),
      orbit: new OrbitView(),
      galaxy: new GalaxyView(),
      cmb: new CmbView(),
    };

    this.resize();
    window.addEventListener('resize', () => this.resize());
    const home = this.views[this.activeId].cameraHome;
    this.camera.position.copy(home.position);
    this.controls.target.copy(home.target);
    this.controls.update();
  }

  get active(): SpaceView {
    return this.views[this.activeId];
  }

  get constellations(): boolean {
    return this._constellations;
  }

  set constellations(v: boolean) {
    this._constellations = v;
    for (const view of Object.values(this.views)) if (view.sky) view.sky.constellationsVisible = v;
  }

  get canFollow(): boolean {
    return typeof this.active.followTarget === 'function';
  }

  setView(id: FrameId, immediate = false): void {
    if (id === this.activeId) return;
    this.activeId = id;
    this.following = false;
    const home = this.views[id].cameraHome;
    if (immediate) {
      this.camera.position.copy(home.position);
      this.controls.target.copy(home.target);
      this.controls.update();
      this.transition = null;
      return;
    }
    this.transition = this.makeTransition(home.position, home.target);
  }

  setFollow(on: boolean): void {
    if (!this.canFollow) on = false;
    if (on === this.following) return;
    this.following = on;
    if (on) {
      this.followArmed = true; // camera is placed on the next frame once the target is known
    } else {
      const home = this.active.cameraHome;
      this.transition = this.makeTransition(home.position, home.target);
    }
  }

  resetCamera(): void {
    if (this.following) {
      this.followArmed = true;
      return;
    }
    const home = this.active.cameraHome;
    this.transition = this.makeTransition(home.position, home.target);
  }

  private makeTransition(to: THREE.Vector3, toT: THREE.Vector3): Transition {
    return { from: this.camera.position.clone(), to: to.clone(), fromT: this.controls.target.clone(), toT: toT.clone(), start: performance.now() };
  }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const v of Object.values(this.views)) v.resize(w, h);
  }

  private warpFor(view: SpaceView): number {
    return this.warpMode === 'auto' ? Math.min(view.maxAutoWarp, pickExaggeration(this.tracker.elapsedS, view.visualSpanS)) : this.warpMode;
  }

  /** Render one frame. Returns the frame dt in seconds. */
  frame(): number {
    const nowMs = performance.now();
    const dtS = Math.min((nowMs - this.lastFrameMs) / 1000, 5);
    this.lastFrameMs = nowMs;

    // Every view keeps its own scene clock running so switching views never jumps.
    for (const v of Object.values(this.views)) this.sceneElapsed[v.id] += this.warpFor(v) * dtS;

    const view = this.active;
    this.warp = this.warpFor(view);
    const sceneElapsedS = this.sceneElapsed[view.id];
    const now = new Date();
    view.update({
      now,
      elapsedS: this.tracker.elapsedS,
      dtS,
      observer: this.tracker.observer,
      sceneNow: new Date(this.tracker.startedAt.getTime() + sceneElapsedS * 1000),
      sceneElapsedS,
      warp: this.warp,
      distanceKm: this.tracker.distanceKm(view.id),
    });

    // Ride along with a body. The camera offset lives in the body's moving basis, so as the body
    // curves along its orbit the view turns with it and the constellations ahead change.
    let basis: { f: THREE.Vector3; u: THREE.Vector3; s: THREE.Vector3; pos: THREE.Vector3 } | null = null;
    if (this.following && view.followTarget) {
      const t = view.followTarget();
      const f = t.forward.clone().normalize();
      const worldUp = new THREE.Vector3(0, 1, 0);
      const s = new THREE.Vector3().crossVectors(f, worldUp).normalize();
      const u = new THREE.Vector3().crossVectors(s, f).normalize();
      basis = { f, u, s, pos: t.position.clone() };
      if (this.followArmed) {
        // behind, above and on the sunward side, so the lit face shows and the Sun sits behind the camera
        this.followOffset.set(-t.distance * 0.75, t.distance * 0.35, -t.distance * 0.55);
        this.followArmed = false;
        this.transition = null;
      }
      this.camera.position
        .copy(basis.pos)
        .addScaledVector(f, this.followOffset.x)
        .addScaledVector(u, this.followOffset.y)
        .addScaledVector(s, this.followOffset.z);
      this.controls.target.copy(basis.pos);
    }

    if (this.transition) {
      const t = Math.min(1, (nowMs - this.transition.start) / TRANSITION_MS);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.transition.from, this.transition.to, e);
      this.controls.target.lerpVectors(this.transition.fromT, this.transition.toT, e);
      if (t >= 1) this.transition = null;
    }
    this.controls.update();
    if (basis) {
      // Persist whatever the user did with the controls, in the body basis.
      const rel = new THREE.Vector3().subVectors(this.camera.position, basis.pos);
      this.followOffset.set(rel.dot(basis.f), rel.dot(basis.u), rel.dot(basis.s));
    }
    this.renderer.render(view.scene, this.camera);
    return dtS;
  }
}
