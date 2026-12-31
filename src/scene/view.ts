import * as THREE from 'three';
import type { FrameId, ObserverLocation } from '../physics/frames';

export interface ViewContext {
  /** real wall-clock time */
  now: Date;
  /** real seconds since page open */
  elapsedS: number;
  /** real frame time step, seconds */
  dtS: number;
  observer: ObserverLocation;
  /**
   * Scene clock. It started at the real page-open time and advances `warp` times faster
   * than real time, so motion that would be invisible becomes visible. Counters in the HUD
   * always use real time; only the drawing uses the scene clock.
   */
  sceneNow: Date;
  /** scene seconds since page open (= ∫ warp dt) */
  sceneElapsedS: number;
  /** current time warp (>= 1) */
  warp: number;
  /** real distance travelled in this frame's reference, km */
  distanceKm: number;
}

export interface CameraHome {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface FollowTarget {
  position: THREE.Vector3;
  /** unit vector of the body's motion */
  forward: THREE.Vector3;
  /** suggested camera distance */
  distance: number;
}

export interface SpaceView {
  readonly id: FrameId;
  readonly scene: THREE.Scene;
  /** Duration in seconds that the view can display as a trail before it wraps / leaves the frame. */
  readonly visualSpanS: number;
  /** Upper bound for the automatic time warp, so the scene never leaps right after load. */
  readonly maxAutoWarp: number;
  readonly cameraHome: CameraHome;
  /** Scale note for the HUD, e.g. "1 AU = 10 units; planets not to scale". */
  readonly scaleNote: string;
  /** Label of the body the camera can ride along with, if any. */
  readonly followLabel?: string;
  update(ctx: ViewContext): void;
  resize(width: number, height: number): void;
  /** Body to ride along with, valid after update(). */
  followTarget?(): FollowTarget;
  /** Real-sky backdrop, when the view has one. */
  readonly sky?: { constellationsVisible: boolean };
}

/** Convert ecliptic/equatorial/galactic right-handed (X, Y, Z-up) to three.js (x, y-up, z). */
export function toThree(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, z, -y);
}
