import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { makeGlow } from './textures';

/**
 * A glowing fat-line trail with a bright head, rendered from a fixed number of samples.
 * Callers provide a sampler `pointAt(fraction)` where fraction 0 = head (now), 1 = tail.
 */
export class Trail {
  readonly group = new THREE.Group();
  readonly samples: number;
  private readonly line: Line2;
  private readonly material: LineMaterial;
  private readonly head: THREE.Sprite;
  private readonly buffer: Float32Array;
  private readonly tmp = new THREE.Vector3();

  constructor(color: number, samples = 160, widthPx = 3, headSize = 0.4) {
    this.samples = samples;
    this.buffer = new Float32Array(samples * 3);
    const geo = new LineGeometry();
    geo.setPositions(this.buffer);
    this.material = new LineMaterial({
      color,
      linewidth: widthPx,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.material.resolution.set(window.innerWidth, window.innerHeight);
    this.line = new Line2(geo, this.material);
    this.line.frustumCulled = false;
    this.head = makeGlow(color, headSize, 0.9);
    this.group.add(this.line, this.head);
  }

  setResolution(w: number, h: number): void {
    this.material.resolution.set(w, h);
  }

  update(pointAt: (fraction: number, out: THREE.Vector3) => void): void {
    for (let i = 0; i < this.samples; i++) {
      pointAt(i / (this.samples - 1), this.tmp);
      this.buffer[i * 3] = this.tmp.x;
      this.buffer[i * 3 + 1] = this.tmp.y;
      this.buffer[i * 3 + 2] = this.tmp.z;
    }
    this.line.geometry.setPositions(this.buffer);
    this.head.position.set(this.buffer[0], this.buffer[1], this.buffer[2]);
  }
}
