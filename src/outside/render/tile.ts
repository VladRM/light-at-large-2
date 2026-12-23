import * as THREE from 'three';
import { sceneMat, type Frame, type Uniforms } from '../../render/util';

/** No edge: the world repeats every x, y units. `sx`, `sy`: how far apart the copies are drawn (at the very end they all come together). `vx`, `vy`: half of what is seen. Written by the renderer once a frame, read by whatever draws. */
export const TILE = { on: false, x: 12, y: 7.2, sx: 12, sy: 7.2, vx: 10, vy: 5.6, u: { uTile: { value: new THREE.Vector2(0, 0) } } };
/** the shortest way on such a world */
export const nearX = (d: number): number => (TILE.on ? d - TILE.x * Math.round(d / TILE.x) : d);
export const nearY = (d: number): number => (TILE.on ? d - TILE.y * Math.round(d / TILE.y) : d);
/** the same in a shader; uTile 0: an ordinary world */
export const NEAR = /* glsl */ `
uniform vec2 uTile; vec2 nr(vec2 d){ return uTile.x > 0. ? d - uTile*floor(d/uTile+.5) : d; }
`;
const MAX = 25;
/** In which places something is to be seen that does not come from a Batch. */
export class Copies {
  n = 1; readonly u = { uCopies: { value: 1 }, uAt_: { value: Array.from({ length: MAX }, () => new THREE.Vector2()) } };
  /** it lies between these corners */
  cover(x0: number, y0: number, x1: number, y1: number, m = 0, vx = TILE.vx, vy = TILE.vy): number {
    const A = this.u.uAt_.value; this.n = 1; A[0]!.set(0, 0);
    if (TILE.on) { const { x: X, y: Y, sx, sy } = TILE; let n = 0; const a = Math.ceil((-vx - m - x1) / X), b = Math.floor((vx + m - x0) / X), c = Math.ceil((-vy - m - y1) / Y), d = Math.floor((vy + m - y0) / Y); for (let j = c; j <= d; j++) for (let i = a; i <= b && n < MAX; i++) A[n++]!.set(i * sx, j * sy); this.n = Math.max(n, 1); }
    this.u.uCopies.value = this.n; return this.n;
  }
}
/** A material whose instances are drawn once per copy: instance i of copy k is i*n+k. */
export function copyMat(frame: Frame, uniforms: Uniforms, copies: Copies, vs: string, fs: string): THREE.RawShaderMaterial {
  return sceneMat(frame, { ...uniforms, ...copies.u }, /* glsl */ `
uniform int uCopies; uniform vec2 uAt_[${MAX}];
#define IID (gl_InstanceID/uCopies)
` + vs.replace(/gl_InstanceID/g, 'IID').replace(/void main\(\)\s*\{/, 'void main_(){') + /* glsl */ `
void main(){ main_(); if (uCopies > 1) gl_Position += uVP*vec4(uAt_[gl_InstanceID-IID*uCopies],0.,0.); }`, fs);
}
