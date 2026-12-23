import * as THREE from 'three';
/** Instances rewritten every frame: a few vec4 each. */
export class Batch {
  n = 0; private data: Float32Array[]; private at: THREE.InstancedBufferAttribute[];
  constructor(private geo: THREE.InstancedBufferGeometry, names: string[], readonly cap: number) {
    this.data = names.map(() => new Float32Array(cap * 4));
    this.at = names.map((s, i) => { const a = new THREE.InstancedBufferAttribute(this.data[i]!, 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(s, a); return a; });
    geo.instanceCount = 0;
  }
  begin(): void { this.n = 0; }
  /** the k-th vec4 of the instance being written */
  set(k: number, a: number, b: number, c: number, d: number): this { if (this.n < this.cap) { const o = this.n * 4, q = this.data[k]!; q[o] = a; q[o + 1] = b; q[o + 2] = c; q[o + 3] = d; } return this; }
  next(): void { if (this.n < this.cap) this.n++; }
  end(m: THREE.Mesh): void { m.visible = this.n > 0; this.geo.instanceCount = this.n; if (this.n) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
}
export type RGB = [number, number, number];
/** hue 0..1 → linear light; dark blues are lifted, yellows held back, so that all weigh about the same */
export function hue3(h: number, sat = 0.84): RGB {
  h = ((h % 1) + 1) % 1; const f = (n: number) => { const k = (n + h * 6) % 6; return Math.pow(1 - sat * Math.max(0, Math.min(k, 4 - k, 1)), 2.2); };
  const c: RGB = [f(5), f(3), f(1)], l = 0.25 * c[0] + 0.6 * c[1] + 0.15 * c[2], g = Math.pow(0.42 / Math.max(l, 0.08), 0.42);
  return [c[0] * g, c[1] * g, c[2] * g];
}
export const mix3 = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const WARM: RGB = [1, 0.93, 0.8];
export const GOLD: RGB = [1, 0.6, 0.17];
/** noise that closes round a circle: x runs over N cells */
export const RINGNOISE = /* glsl */ `
float ln(float d, float w){ float x = d/w; return exp(-x*x); }
float wn(float x, float y, float N){ vec2 p = vec2(x,y), i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = mod(i.x,N), b = mod(i.x+1.,N);
  return mix(mix(h21(vec2(a,i.y)), h21(vec2(b,i.y)), f.x), mix(h21(vec2(a,i.y+1.)), h21(vec2(b,i.y+1.)), f.x), f.y); }
`;
