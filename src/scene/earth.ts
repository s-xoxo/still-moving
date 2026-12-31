import * as THREE from 'three';
import { makeAtmosphere } from './atmosphere';

/**
 * Textured Earth built from NASA Blue Marble imagery (via the three.js example set):
 * day surface, ocean specular, cloud layer and city lights that only show on the night side.
 * Texture longitude 0 (Greenwich) faces local +x; rotate the surface about y by the sidereal
 * angle to place it correctly.
 */
export interface EarthOptions {
  radius: number;
  clouds?: boolean;
  atmosphere?: boolean;
  segments?: number;
}

const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();

function tex(name: string, srgb: boolean): THREE.Texture {
  let t = cache.get(name);
  if (!t) {
    t = loader.load(`${base}textures/${name}`);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    cache.set(name, t);
  }
  return t;
}

export class Earth {
  readonly group = new THREE.Group();
  readonly surface: THREE.Mesh;
  readonly clouds?: THREE.Mesh;
  private readonly sunDir = { value: new THREE.Vector3(1, 0, 0) };

  constructor(opts: EarthOptions) {
    const seg = opts.segments ?? 96;
    const mat = new THREE.MeshPhongMaterial({
      map: tex('earth_day.jpg', true),
      specularMap: tex('earth_specular.jpg', false),
      specular: new THREE.Color(0x3a3a3a),
      shininess: 22,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex('earth_lights.png', true),
      emissiveIntensity: 1.1,
    });
    // City lights fade in only where the Sun is below the horizon.
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = this.sunDir;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 sunView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float night = smoothstep(0.10, -0.12, dot(normalize(vNormal), sunView));
          totalEmissiveRadiance *= night;`,
        );
    };
    this.surface = new THREE.Mesh(new THREE.SphereGeometry(opts.radius, seg, seg / 2), mat);
    this.group.add(this.surface);

    if (opts.clouds !== false) {
      this.clouds = new THREE.Mesh(
        new THREE.SphereGeometry(opts.radius * 1.012, seg, seg / 2),
        new THREE.MeshPhongMaterial({
          color: 0xffffff,
          alphaMap: tex('earth_clouds.png', false),
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          shininess: 4,
        }),
      );
      this.group.add(this.clouds);
    }
    if (opts.atmosphere !== false) this.group.add(makeAtmosphere(opts.radius * 1.035, 0x6fb8ff, 1.3));
  }

  /** World-space direction from Earth toward the Sun. */
  setSunDirection(dir: THREE.Vector3): void {
    this.sunDir.value.copy(dir).normalize();
  }

  /** Sidereal rotation angle of the Greenwich meridian (radians about local y). */
  setSpin(angle: number): void {
    this.surface.rotation.y = angle;
    if (this.clouds) this.clouds.rotation.y = angle * 1.03 + 0.6;
  }
}
