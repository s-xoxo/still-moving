import * as THREE from 'three';

/** Fresnel rim glow for a planet: a slightly larger sphere that lights up at the limb. */
export function makeAtmosphere(radius: number, color: number, strength = 1.0): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uStrength; varying vec3 vN; varying vec3 vV;
      void main(){
        float rim = pow(1.0 - max(dot(vN, vV), 0.0), 3.2);
        gl_FragColor = vec4(uColor * rim * uStrength, rim * uStrength); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
}
