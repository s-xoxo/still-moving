import * as THREE from 'three';
import { DEG, EARTH_ROT_OMEGA, OBLIQUITY_DEG, SIDEREAL_DAY_S, TWO_PI } from '../physics/constants';
import { FRAME_BY_ID } from '../physics/frames';
import { EARTH, gmstRad, heliocentricState } from '../physics/kepler';
import { Earth } from './earth';
import { RealSky } from './realSky';
import { makeGlow, makeLabel } from './textures';
import { Trail } from './trail';
import { toThree, type SpaceView, type ViewContext } from './view';

/**
 * Earth seen from an inertial (non-rotating) frame. 1 unit = Earth equatorial radius.
 * The planet turns at the true sidereal rate; the observer marker drags a trail along its
 * latitude circle. Sunlight comes from the real direction of the Sun for the current date.
 */
export class RotationView implements SpaceView {
  readonly id = 'rotation' as const;
  readonly scene = new THREE.Scene();
  readonly visualSpanS = SIDEREAL_DAY_S;
  readonly maxAutoWarp = 1e3;
  /** Camera home follows the observer so the marker and its trail are always in view. */
  get cameraHome(): { position: THREE.Vector3; target: THREE.Vector3 } {
    const a = this.theta - 0.55; // slightly behind the marker, along the trail
    const dist = 4.3;
    return {
      position: new THREE.Vector3(dist * Math.cos(a), 1.0 + Math.sin(this.phi) * 1.2, -dist * Math.sin(a)),
      target: new THREE.Vector3(0, -0.25, 0),
    };
  }
  private theta = 0;
  private phi = 0;
  readonly scaleNote = '1 unit = 지구 반지름 6,378 km · 자전은 항성일 기준(배속 적용) · 햇빛 방향은 오늘 날짜 기준';

  private readonly earth: Earth;
  private readonly marker: THREE.Group;
  private readonly latitudeRing: THREE.Line;
  private readonly sun: THREE.DirectionalLight;
  private readonly trail: Trail;
  private readonly label: THREE.Sprite;
  private readonly frame = FRAME_BY_ID.rotation;
  readonly sky: RealSky;

  constructor() {
    this.sky = new RealSky('equatorial');
    this.scene.add(this.sky.group);
    this.scene.add(new THREE.AmbientLight(0x8fa3c8, 0.7));
    this.scene.add(new THREE.HemisphereLight(0x5577aa, 0x221a10, 0.3));
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
    this.scene.add(this.sun);

    this.earth = new Earth({ radius: 1, segments: 128 });
    this.scene.add(this.earth.group);

    // rotation axis
    const axisGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1.5, 0), new THREE.Vector3(0, 1.5, 0)]);
    const axis = new THREE.Line(axisGeo, new THREE.LineDashedMaterial({ color: 0x8fb3cc, dashSize: 0.06, gapSize: 0.04, transparent: true, opacity: 0.6 }));
    axis.computeLineDistances();
    this.scene.add(axis);

    this.latitudeRing = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: this.frame.color, dashSize: 0.05, gapSize: 0.05, transparent: true, opacity: 0.45 }),
    );
    this.scene.add(this.latitudeRing);

    this.marker = new THREE.Group();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.marker.add(dot, makeGlow(this.frame.color, 0.22, 0.9));
    this.scene.add(this.marker);

    this.label = makeLabel('당신', this.frame.cssColor, 0.11);
    this.scene.add(this.label);

    this.trail = new Trail(this.frame.color, 200, 3.5, 0.12);
    this.scene.add(this.trail.group);

    this.rebuildRing(0);
    this.theta = gmstRad(new Date());
  }

  private lastLat = NaN;

  private rebuildRing(latDeg: number): void {
    const phi = latDeg * DEG;
    const r = Math.cos(phi) * 1.004;
    const y = Math.sin(phi) * 1.004;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 180; i++) {
      const a = (i / 180) * TWO_PI;
      pts.push(new THREE.Vector3(r * Math.cos(a), y, -r * Math.sin(a)));
    }
    this.latitudeRing.geometry.dispose();
    this.latitudeRing.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    this.latitudeRing.computeLineDistances();
    this.lastLat = latDeg;
  }

  update(ctx: ViewContext): void {
    const { now, sceneNow, observer } = ctx;
    if (observer.latitudeDeg !== this.lastLat) this.rebuildRing(observer.latitudeDeg);

    // Greenwich sits at the sidereal angle; the observer's meridian is `longitude` further east.
    const gmst = gmstRad(sceneNow);
    this.earth.setSpin(gmst);
    const theta = gmst + observer.longitudeDeg * DEG;
    this.theta = theta;

    const phi = observer.latitudeDeg * DEG;
    this.phi = phi;
    const cphi = Math.cos(phi), sphi = Math.sin(phi);
    const R = 1.004;
    this.marker.position.set(R * cphi * Math.cos(theta), R * sphi, -R * cphi * Math.sin(theta));
    this.label.position.copy(this.marker.position).multiplyScalar(1.14);

    // Sun direction: opposite of Earth's heliocentric position, rotated from ecliptic to equatorial.
    const e = heliocentricState(EARTH, now);
    const eps = OBLIQUITY_DEG * DEG;
    const sx = -e.x, sy = -e.y, sz = -e.z;
    const eqX = sx, eqY = sy * Math.cos(eps) - sz * Math.sin(eps), eqZ = sy * Math.sin(eps) + sz * Math.cos(eps);
    toThree(eqX, eqY, eqZ, this.sun.position).normalize();
    this.earth.setSunDirection(this.sun.position);
    this.sun.position.multiplyScalar(10);

    // Trail along the latitude circle: the path covered on the scene clock, at most one day.
    const span = Math.min(ctx.sceneElapsedS, SIDEREAL_DAY_S);
    this.trail.update((f, out) => {
      const a = theta - EARTH_ROT_OMEGA * span * f;
      out.set(R * cphi * Math.cos(a), R * sphi, -R * cphi * Math.sin(a));
    });
  }

  resize(w: number, h: number): void {
    this.trail.setResolution(w, h);
  }
}
