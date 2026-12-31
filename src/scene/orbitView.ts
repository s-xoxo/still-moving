import * as THREE from 'three';
import { DEG } from '../physics/constants';
import { FRAME_BY_ID } from '../physics/frames';
import { EARTH, PLANETS, gmstRad, heliocentricState, type KeplerElements } from '../physics/kepler';
import { Earth } from './earth';
import { PLANET_SPECS, planetTexture, sunMaterial } from './planetTextures';
import { makeAtmosphere } from './atmosphere';
import { RealSky } from './realSky';
import { makeGlow, makeLabel } from './textures';
import { Trail } from './trail';
import { toThree, type FollowTarget, type SpaceView, type ViewContext } from './view';

const AU_UNITS = 10;

/** Sidereal rotation period (s) and axial tilt (deg) for the visual spin. */
const SPIN: Record<string, { periodS: number; tiltDeg: number }> = {
  Mercury: { periodS: 58.646 * 86400, tiltDeg: 0.03 },
  Venus: { periodS: -243.025 * 86400, tiltDeg: 177.4 },
  Earth: { periodS: 86164.0905, tiltDeg: 23.44 },
  Mars: { periodS: 88642.66, tiltDeg: 25.19 },
};

interface PlanetNode {
  el: KeplerElements;
  pivot: THREE.Group; // positioned on the orbit, tilted
  mesh?: THREE.Mesh; // spins inside the pivot (procedural planets)
  earth?: Earth;
  label: THREE.Sprite;
  orbit: THREE.Line;
}

/**
 * Inner Solar System. 1 AU = 10 units. Planet positions come from JPL Keplerian elements
 * evaluated on the scene clock; sizes are not to scale. Surfaces are procedural.
 */
export class OrbitView implements SpaceView {
  readonly id = 'orbit' as const;
  readonly scene = new THREE.Scene();
  readonly visualSpanS: number;
  readonly maxAutoWarp = 1e5;
  readonly cameraHome = { position: new THREE.Vector3(6, 20, 24), target: new THREE.Vector3(0, 0, 0) };
  readonly scaleNote = '1 AU = 10 units · 행성 위치는 JPL 궤도 요소로 계산 (접속 시각의 실제 배치에서 배속 진행) · 크기는 비율 아님';
  readonly followLabel = '지구 시점';

  private readonly planets: PlanetNode[] = [];
  private readonly earthNode: PlanetNode;
  private readonly trail: Trail;
  private readonly sunMat: THREE.ShaderMaterial;
  private readonly frame = FRAME_BY_ID.orbit;
  private readonly tmp = new THREE.Vector3();
  readonly sky: RealSky;
  private readonly follow: FollowTarget = { position: new THREE.Vector3(), forward: new THREE.Vector3(1, 0, 0), distance: 1.7 };
  private orbitsBuiltFor = 0;

  constructor() {
    this.visualSpanS = heliocentricState(EARTH, new Date()).periodS;
    this.sky = new RealSky('ecliptic');
    this.scene.add(this.sky.group);
    // Night sides stay readable: earthshine / starlight fill plus a cool hemisphere tint.
    this.scene.add(new THREE.AmbientLight(0x8fa3c8, 0.75));
    this.scene.add(new THREE.HemisphereLight(0x5577aa, 0x221a10, 0.35));

    const sunLight = new THREE.PointLight(0xfff2d0, 900, 0, 2);
    this.scene.add(sunLight);
    this.sunMat = sunMaterial();
    const sun = new THREE.Mesh(new THREE.SphereGeometry(0.5, 64, 48), this.sunMat);
    this.scene.add(sun, makeGlow(0xffc864, 2.6, 0.8), makeGlow(0xffb040, 4.5, 0.05));
    const sunLabel = makeLabel('태양', '#ffd27a', 0.7);
    sunLabel.position.set(0, 1.3, 0);
    this.scene.add(sunLabel);

    for (const el of PLANETS) {
      const isEarth = el === EARTH;
      const radius = el.displayRadius * 1.35;
      const pivot = new THREE.Group();
      let mesh: THREE.Mesh | undefined;
      let earth: Earth | undefined;
      if (isEarth) {
        earth = new Earth({ radius, segments: 96 });
        // Axis tilted toward ecliptic +Y (three -z): the north pole leans toward the June-solstice Sun.
        pivot.rotation.x = -SPIN.Earth.tiltDeg * DEG;
        pivot.add(earth.group);
      } else {
        const spec = PLANET_SPECS[el.name];
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius, 48, 32),
          new THREE.MeshStandardMaterial({ map: planetTexture(spec), roughness: 0.95, metalness: 0 }),
        );
        pivot.rotation.z = -SPIN[el.name].tiltDeg * DEG;
        pivot.add(mesh);
      }

      if (el.name === 'Venus') {
        pivot.add(makeAtmosphere(radius * 1.04, 0xffe2a0, 0.9));
      } else if (el.name === 'Mars') {
        pivot.add(makeAtmosphere(radius * 1.03, 0xffa070, 0.45));
      }

      const label = makeLabel(el.nameKo, isEarth ? this.frame.cssColor : '#c9d4e3', isEarth ? 0.6 : 0.45);
      const orbit = new THREE.Line(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: isEarth ? this.frame.color : 0x7f8ea3, transparent: true, opacity: isEarth ? 0.45 : 0.3 }),
      );
      this.scene.add(pivot, label, orbit);
      if (isEarth) pivot.add(makeGlow(0x6fb6ff, 0.55, 0.25));
      const node: PlanetNode = { el, pivot, mesh, earth, label, orbit };
      this.planets.push(node);
    }
    this.earthNode = this.planets.find((p) => p.el === EARTH)!;

    this.trail = new Trail(this.frame.color, 240, 4, 0.3);
    this.scene.add(this.trail.group);
  }

  private buildOrbits(now: Date): void {
    for (const p of this.planets) {
      const st = heliocentricState(p.el, now);
      const N = 256;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= N; i++) {
        const t = new Date(now.getTime() + (st.periodS * 1000 * i) / N);
        const s = heliocentricState(p.el, t);
        pts.push(toThree(s.x, s.y, s.z).multiplyScalar(AU_UNITS));
      }
      p.orbit.geometry.dispose();
      p.orbit.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    }
    this.orbitsBuiltFor = now.getTime();
  }

  update(ctx: ViewContext): void {
    const { sceneNow, sceneElapsedS } = ctx;
    if (Math.abs(sceneNow.getTime() - this.orbitsBuiltFor) > 86_400_000 * 30) this.buildOrbits(sceneNow);
    this.sunMat.uniforms.uTime.value = performance.now() / 1000;

    const sceneS = sceneNow.getTime() / 1000;
    for (const p of this.planets) {
      const s = heliocentricState(p.el, sceneNow);
      toThree(s.x, s.y, s.z, p.pivot.position).multiplyScalar(AU_UNITS);
      p.label.position.copy(p.pivot.position).add(this.tmp.set(0, 0.9, 0));
      if (p.earth) {
        p.earth.setSpin(gmstRad(sceneNow));
        p.earth.setSunDirection(this.tmp.copy(p.pivot.position).negate());
      } else if (p.mesh) {
        const spin = SPIN[p.el.name];
        p.mesh.rotation.y = ((sceneS % Math.abs(spin.periodS)) / spin.periodS) * Math.PI * 2;
      }
    }

    // Trail: the path covered on the scene clock, at most one orbit.
    const spanMs = Math.min(sceneElapsedS, this.visualSpanS) * 1000;
    this.trail.update((f, out) => {
      const s = heliocentricState(EARTH, new Date(sceneNow.getTime() - spanMs * f));
      toThree(s.x, s.y, s.z, out).multiplyScalar(AU_UNITS);
    });

    // Follow target: Earth with its direction of motion (position one hour ahead minus now).
    const ahead = heliocentricState(EARTH, new Date(sceneNow.getTime() + 3600_000));
    this.follow.position.copy(this.earthNode.pivot.position);
    toThree(ahead.x, ahead.y, ahead.z, this.follow.forward).multiplyScalar(AU_UNITS).sub(this.follow.position).normalize();
  }

  followTarget(): FollowTarget {
    return this.follow;
  }

  resize(w: number, h: number): void {
    this.trail.setResolution(w, h);
  }
}
