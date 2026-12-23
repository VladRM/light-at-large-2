import * as THREE from 'three';
import { FRAME, HEAD } from './glsl';

export type Uniforms = Record<string, THREE.IUniform>;
export const HITS = 12;

export function frameUniforms() {
  return {
    uVP: { value: new THREE.Matrix4() },
    uCamRight: { value: new THREE.Vector3(1, 0, 0) },
    uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    uHalf: { value: new THREE.Vector2(1, 1) },
    uPx: { value: 1 },
    uUnit: { value: 0.01 },
    uTime: { value: 0 },
    uFlow: { value: 0 },
    uDir: { value: 1 },
    uDist: { value: 20 },
    uBeat: { value: 0 },
    uPulse: { value: 0 },
    uSwell: { value: 0 },
    uTilt: { value: 0 },
    uPupil: { value: new THREE.Vector4(0, 0, 0, 1) },
    uHits: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 99, 0)) },
    uHitCol: { value: Array.from({ length: HITS }, () => new THREE.Vector3(1, 1, 1)) },
  };
}
export type Frame = ReturnType<typeof frameUniforms>;

/** Material drawn into the HDR scene: premultiplied over, no depth. */
export function sceneMat(frame: Frame, uniforms: Uniforms, vs: string, fs: string): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...frame, ...uniforms },
    vertexShader: HEAD + FRAME + vs,
    fragmentShader: HEAD + FRAME + 'out vec4 o;\n' + fs,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, order: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = order;
  m.matrixAutoUpdate = false;
  return m;
}

/** Strip of n points; attribute aV = (index 0..n-1, side ±1). */
export function stripGeo(n: number, instances: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const v = new Float32Array(n * 4);
  const ix = new Uint32Array((n - 1) * 6);
  for (let i = 0; i < n; i++) { v[i * 4] = i; v[i * 4 + 1] = -1; v[i * 4 + 2] = i; v[i * 4 + 3] = 1; }
  for (let i = 0; i < n - 1; i++) ix.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
  g.setAttribute('aV', new THREE.BufferAttribute(v, 2));
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  g.instanceCount = instances;
  return g;
}

/** Unit quad, corners ±1 in aV. */
export function quadGeo(instances: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aV', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = instances;
  return g;
}

const triGeo = new THREE.BufferGeometry();
triGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const triCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export const PASS_VS = `in vec3 position; out vec2 uv; void main(){ uv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;

/** Full-screen pass. */
export class Pass {
  readonly scene = new THREE.Scene();
  readonly mat: THREE.RawShaderMaterial;
  constructor(uniforms: Uniforms, fs: string) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms,
      vertexShader: HEAD + PASS_VS,
      fragmentShader: HEAD + 'in vec2 uv; out vec4 o;\n' + fs,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    const m = new THREE.Mesh(triGeo, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }
  get u(): Uniforms { return this.mat.uniforms; }
  draw(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void {
    r.setRenderTarget(target);
    r.render(this.scene, triCam);
  }
  dispose(): void { this.mat.dispose(); }
}

export function rt(w: number, h: number, type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
    type, format: THREE.RGBAFormat, magFilter: filter, minFilter: filter as THREE.MinificationTextureFilter,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
  });
}

export class PingPong {
  a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget;
  constructor(w: number, h: number, type: THREE.TextureDataType, filter?: THREE.MagnificationTextureFilter) {
    this.a = rt(w, h, type, filter); this.b = rt(w, h, type, filter);
  }
  swap(): void { const t = this.a; this.a = this.b; this.b = t; }
  dispose(): void { this.a.dispose(); this.b.dispose(); }
}

export const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (x: number) => { const t = clamp(x); return t * t * t * (t * (t * 6 - 15) + 10); };
