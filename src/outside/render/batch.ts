import * as THREE from 'three';
import { TILE } from './tile';
/** Instances rewritten every frame: a few vec4 each. */
export class Batch {
  n = 0; private data: Float32Array[]; private at: THREE.InstancedBufferAttribute[]; private wide: THREE.InstancedBufferAttribute[] | null = null; private isWide = false; private solo: Uint8Array; private ax: Float32Array; private ay: Float32Array;
  /** `reach`: how far instance i is drawn round its place (first vec4, x y; with `seg` also z w; with `pack` its place is told by `from` and the copy is written into the last number of the second vec4) */
  constructor(private geo: THREE.InstancedBufferGeometry, private names: string[], readonly cap: number, private reach: ((d: Float32Array[], o: number) => number) | null = null, private seg = false, private pack = false) {
    this.solo = new Uint8Array(cap); this.ax = new Float32Array(pack ? cap : 0); this.ay = new Float32Array(pack ? cap : 0);
    this.data = names.map(() => new Float32Array(cap * 4));
    this.at = names.map((s, i) => { const a = new THREE.InstancedBufferAttribute(this.data[i]!, 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(s, a); return a; });
    geo.instanceCount = 0;
  }
  begin(): void { this.n = 0; }
  /** the k-th vec4 of the instance being written */
  set(k: number, a: number, b: number, c: number, d: number): this { if (this.n < this.cap) { const o = this.n * 4, q = this.data[k]!; q[o] = a; q[o + 1] = b; q[o + 2] = c; q[o + 3] = d; } return this; }
  next(): void { if (this.n < this.cap) { this.solo[this.n] = 0; this.n++; } }
  /** the last one is only here, not in the copies of the world */
  alone(): void { if (this.n) this.solo[this.n - 1] = 1; }
  from(x: number, y: number): this { if (this.n < this.cap) { this.ax[this.n] = x; this.ay[this.n] = y; } return this; }
  end(m: THREE.Mesh): void { if (TILE.on && this.reach) { this.spread(m); return; } if (this.isWide) { this.isWide = false; this.room(); this.names.forEach((s, i) => this.geo.setAttribute(s, this.at[i]!)); }
    m.visible = this.n > 0; this.geo.instanceCount = this.n; if (this.n) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
  /** three remembers how many instances the first buffers had */
  private room(): void { delete (this.geo as unknown as { _maxInstanceCount?: number })._maxInstanceCount; }
  /** No edge: every instance once in every place where it can be seen. */
  private spread(m: THREE.Mesh): void {
    const cap = Math.min(this.cap * 9, 3600); if (!this.wide) this.wide = this.names.map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; });
    if (!this.isWide) { this.isWide = true; this.room(); this.names.forEach((s, i) => this.geo.setAttribute(s, this.wide![i]!)); }
    const D = this.data, W = this.wide, { x: X, y: Y, sx, sy, vx, vy } = TILE, A = D[0]!; let n = 0;
    for (let k = 0; k < this.n; k++) {
      const o = k * 4, r = this.reach!(D, o), px = this.pack ? this.ax[k]! : A[o]!, py = this.pack ? this.ay[k]! : A[o + 1]!, qx = this.seg ? A[o + 2]! : px, qy = this.seg ? A[o + 3]! : py, one = this.solo[k]!;
      const a = one ? 0 : Math.ceil((-vx - r - Math.max(px, qx)) / X), b = one ? 0 : Math.floor((vx + r - Math.min(px, qx)) / X), c = one ? 0 : Math.ceil((-vy - r - Math.max(py, qy)) / Y), d = one ? 0 : Math.floor((vy + r - Math.min(py, qy)) / Y);
      for (let j = c; j <= d; j++) for (let i = a; i <= b && n < cap; i++) {
        const q = n * 4; for (let w = 0; w < D.length; w++) { const s = D[w]!, t = W[w]!.array as Float32Array; t[q] = s[o]!; t[q + 1] = s[o + 1]!; t[q + 2] = s[o + 2]!; t[q + 3] = s[o + 3]!; }
        if (this.pack) (W[1]!.array as Float32Array)[q + 3] = i + 100 * j; else { const t = W[0]!.array as Float32Array; t[q]! += i * sx; t[q + 1]! += j * sy; if (this.seg) { t[q + 2]! += i * sx; t[q + 3]! += j * sy; } } n++;
      }
    }
    m.visible = n > 0; this.geo.instanceCount = n; if (n) for (const a of W) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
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
