import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, type Frame } from '../../render/util';
import type { Vec } from '../types';
import { RINGNOISE, type RGB } from './batch';
import { Copies, copyMat } from './tile';

const CTRL = 500, SUB = 4, W = 2048;
/** Light which lies next to light does not add up: a line that turns on itself keeps its brightness. */
const brightest = (m: THREE.RawShaderMaterial): THREE.RawShaderMaterial => { m.blendEquation = THREE.MaxEquation; return m; };

/** The points of a line, smoothed once per frame into one buffer: row 0 x, y, arc length, heat; row 1 colour, flare. No garbage. */
export class Strand {
  readonly data = new Float32Array(W * 2 * 4); readonly tex: THREE.DataTexture;
  /** fine points, control points, length */ n = 0; m = 0; len = 0; /** where it lies */ readonly box = [0, 0, 0, 0];
  private cx = new Float32Array(CTRL + 2); private cy = new Float32Array(CTRL + 2); private heat = new Float32Array(CTRL + 2); private col = new Float32Array((CTRL + 2) * 4);
  constructor() { this.tex = new THREE.DataTexture(this.data, W, 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true; }
  begin(line: readonly Vec[], head: Vec, base: RGB): void {
    const st = Math.max(1, Math.ceil(line.length / (CTRL - 1))); let m = 0; const X = this.cx, Y = this.cy;
    if (line.length && Math.hypot(line[0]!.x - head.x, line[0]!.y - head.y) > 1e-3) { X[0] = head.x; Y[0] = head.y; m = 1; }
    for (let i = 0; i < line.length && m < CTRL; i += st) { const p = line[i]!; X[m] = p.x; Y[m] = p.y; m++; }
    if (st > 1 && m > 0 && m < CTRL) { const p = line[line.length - 1]!; X[m] = p.x; Y[m] = p.y; m++; }
    let px = X[0]!, py = Y[0]!; for (let i = 1; i < m - 1; i++) { const x = X[i]!, y = Y[i]!; X[i] = (px + 2 * x + X[i + 1]!) / 4; Y[i] = (py + 2 * y + Y[i + 1]!) / 4; px = x; py = y; }
    this.m = m; for (let i = 0; i < m; i++) { this.heat[i] = 0; const o = i * 4; this.col[o] = base[0]; this.col[o + 1] = base[1]; this.col[o + 2] = base[2]; this.col[o + 3] = 0; }
  }
  /** nearest control point */
  near(x: number, y: number): number { let b = -1, d = 1e9; for (let i = 0; i < this.m; i++) { const u = this.cx[i]! - x, v = this.cy[i]! - y, q = u * u + v * v; if (q < d) { d = q; b = i; } } return b; }
  /** how far this place is from control point i */
  off(i: number, x: number, y: number): number { return Math.hypot(this.cx[i]! - x, this.cy[i]! - y); }
  /** a bead lends the line its colour */
  dye(x: number, y: number, c: RGB, flare: number): void {
    const k = this.near(x, y); if (k < 0) return; for (let i = Math.max(0, k - 3); i <= Math.min(this.m - 1, k + 3); i++) { const o = i * 4, d = (i - k) / 1.9, w = Math.exp(-d * d) * 0.9; for (let j = 0; j < 3; j++) this.col[o + j]! += (c[j]! - this.col[o + j]!) * w; this.col[o + 3] = Math.max(this.col[o + 3]!, flare * w); }
  }
  /** somebody leans on it here */
  strain(x: number, y: number, a: number, width = 0.42): void {
    const k = this.near(x, y); if (k < 0) return; const d0 = ((this.cx[k]! - x) ** 2 + (this.cy[k]! - y) ** 2) / (width * width); if (d0 > 4) return;
    for (let i = 0; i < this.m; i++) { const u = this.cx[i]! - x, v = this.cy[i]! - y, q = (u * u + v * v) / (width * width) - d0; if (q < 6) this.heat[i] = Math.max(this.heat[i]!, a * Math.exp(-q)); }
  }
  end(): void {
    const m = this.m, D = this.data, X = this.cx, Y = this.cy, H = this.heat, C = this.col, R = W * 4; this.n = 0; this.len = 0; if (m < 2) return;
    // the ends are mirrored, so that the curve goes through them
    const gx = (i: number) => (i < 0 ? 2 * X[0]! - X[1]! : i >= m ? 2 * X[m - 1]! - X[m - 2]! : X[i]!), gy = (i: number) => (i < 0 ? 2 * Y[0]! - Y[1]! : i >= m ? 2 * Y[m - 1]! - Y[m - 2]! : Y[i]!);
    let n = 0, s = 0, lx = X[0]!, ly = Y[0]!, x0 = lx, y0 = ly, x1 = lx, y1 = ly;
    for (let i = 0; i < m - 1; i++) {
      const ax = gx(i - 1), bx = X[i]!, cx = X[i + 1]!, dx = gx(i + 2), ay = gy(i - 1), by = Y[i]!, cy = Y[i + 1]!, dy = gy(i + 2), o0 = i * 4, o1 = o0 + 4;
      for (let k = 0; k < (i === m - 2 ? SUB + 1 : SUB); k++) {
        const f = k / SUB, g = 1 - f, a = (g * g * g) / 6, b = (3 * f * f * f - 6 * f * f + 4) / 6, c = (-3 * f * f * f + 3 * f * f + 3 * f + 1) / 6, d = (f * f * f) / 6;
        const x = a * ax + b * bx + c * cx + d * dx, y = a * ay + b * by + c * cy + d * dy; s += Math.hypot(x - lx, y - ly); lx = x; ly = y; if (x < x0) x0 = x; else if (x > x1) x1 = x; if (y < y0) y0 = y; else if (y > y1) y1 = y; const o = n * 4;
        D[o] = x; D[o + 1] = y; D[o + 2] = s; D[o + 3] = H[i]! * g + H[i + 1]! * f;
        for (let j = 0; j < 4; j++) D[R + o + j] = C[o0 + j]! * g + C[o1 + j]! * f; n++;
      }
    }
    this.n = n; this.len = s; const B = this.box; B[0] = x0; B[1] = y0; B[2] = x1; B[3] = y1; this.tex.needsUpdate = true;
  }
  copy(o: Strand): void { this.data.set(o.data); for (let i = 0; i < 4; i++) this.box[i] = o.box[i]!; this.n = o.n; this.len = o.len; this.m = o.m; this.tex.needsUpdate = true; }
  /** to the other side of the middle */
  flip(): void { for (let i = 0; i < this.n; i++) { this.data[i * 4]! *= -1; this.data[i * 4 + 1]! *= -1; } const [a, b, c, d] = this.box as [number, number, number, number]; this.box[0] = -c; this.box[1] = -d; this.box[2] = -a; this.box[3] = -b; }
  /** arc length at the fine point nearest to p */
  arc(p: Vec): number { let b = 0, d = 1e9; for (let i = 0; i < this.n; i++) { const u = this.data[i * 4]! - p.x, v = this.data[i * 4 + 1]! - p.y, q = u * u + v * v; if (q < d) { d = q; b = this.data[i * 4 + 2]!; } } return b; }
  point(s: number, out: Vec): Vec { let a = 0, b = Math.max(0, this.n - 1); while (b - a > 1) { const c = (a + b) >> 1; if (this.data[c * 4 + 2]! < s) a = c; else b = c; } out.x = this.data[b * 4]!; out.y = this.data[b * 4 + 1]!; return out; }
}

export interface FilamentLook { mirror?: boolean; width?: number; gain?: number; tint?: RGB; own?: number }
/** A living filament: a hair of white light, two threads twisting round it, a coloured breath. Exact distance to the curve, so there are no joints. */
export class Filament {
  readonly group = new THREE.Group(); private glow: THREE.Mesh; private core: THREE.Mesh; private gg = quadGeo(1); private gc = quadGeo(1); private cp = new Copies();
  readonly u;
  constructor(frame: Frame, readonly strand: Strand, order: number, look: FilamentLook = {}) {
    this.u = {
      uLine: { value: strand.tex }, uLen: { value: 1 }, uSign: { value: look.mirror ? -1 : 1 }, uWide: { value: look.width ?? 1 }, uGain: { value: look.gain ?? 1 }, uTint: { value: new THREE.Vector3(...(look.tint ?? [1, 1, 1])) }, uOwn: { value: look.own ?? 1 },
      uFull: { value: 0 }, uFrom: { value: -1 }, uTo: { value: 1e5 }, uHotEnd: { value: 0 }, /** somebody else's: a blade */ uBlade: { value: 0 }, /** strength and length of the flames behind the head */ uFire: { value: new THREE.Vector2(0, 1) },
    };
    const vs = (step: number, ext: string) => /* glsl */ `
in vec2 aV; uniform sampler2D uLine; uniform float uSign, uWide, uFrom, uTo, uFull; uniform vec2 uFire; out vec2 vP; flat out vec4 vS; flat out vec4 vT; flat out vec3 vC0, vC1; flat out float vE;
void main(){
  int i = gl_InstanceID*${step}, last = textureSize(uLine,0).x-1; vec4 a = texelFetch(uLine, ivec2(min(i,last),0), 0), b = texelFetch(uLine, ivec2(min(i+${step},last),0), 0), ca = texelFetch(uLine, ivec2(min(i,last),1), 0), cb = texelFetch(uLine, ivec2(min(i+${step},last),1), 0);
  if (b.z < uFrom || a.z > uTo) { gl_Position = vec4(2.,2.,2.,1.); return; }
  a.xy *= uSign; b.xy *= uSign; vec2 d = b.xy-a.xy; float l = length(d); vec2 t = l > 1e-6 ? d/l : vec2(1.,0.); float ht = max(a.w,b.w), fr = uFire.x*max(1.-a.z/uFire.y,0.), e = ${ext}; vE = .30 + .14*min(uFull+ht,1.) + .42*fr;
  vP = (aV.x < 0. ? a.xy - t*e : b.xy + t*e) + vec2(-t.y,t.x)*aV.y*e; vS = vec4(a.xy,b.xy); vT = vec4(a.z,b.z,a.w,b.w); vC0 = ca.rgb*(1.+ca.a); vC1 = cb.rgb*(1.+cb.a);
  gl_Position = uVP*vec4(vP,0.,1.); gl_Position.z = 0.;
}`;
    const fs = (core: boolean) => NOISE + RINGNOISE + /* glsl */ `
#define CORE ${core ? 1 : 0}
in vec2 vP; flat in vec4 vS, vT; flat in vec3 vC0, vC1; flat in float vE; uniform float uLen, uWide, uGain, uFull, uFrom, uTo, uOwn, uHotEnd, uBlade; uniform vec2 uFire; uniform vec3 uTint;
void main(){
  vec2 d = vS.zw-vS.xy, q = vP-vS.xy; float h0 = dot(q,d)/max(dot(d,d),1e-12), h = clamp(h0,0.,1.); vec2 e = q-d*h; float x = length(e); if (x > vE) discard; float sx = x*sign(d.x*q.y-d.y*q.x), s = mix(vT.x,vT.y,h), heat = mix(vT.z,vT.w,h), u = clamp(s/uLen,0.,1.), px = uUnit/uPx;
  float taper = mix(1.,.40,pow(u,.8)), ends = smoothstep(0.,.5,s)*smoothstep(0.,.5,uLen-s); vec3 tint = mix(uTint, mix(vC0,vC1,h)*uTint, uOwn);
  // light runs along it towards you
  float run = wn(s*1.35 + uTime*2.6, 3., 4096.), run2 = wn(s*.42 + uTime*1.1, 9., 4096.); float live = .62 + .75*run*run + .25*run2;
  float w0 = (.0115 + .009*uFull + .016*heat)*taper*uWide, w = max(w0, px*.62), dim = min(w0/(px*.62),1.); float g = x/w;
  vec3 hot = mix(vec3(1.,.95,.88), tint, .16); float bright = mix(3.4,1.5,u);
  if (uFull > .001) { float ph = s*.55 - uTime*.35; vec3 ir = .5+.5*cos(TAU*(ph+vec3(0.,.33,.67))); vec3 gold = vec3(1.,.74,.34); tint = mix(tint, mix(gold, ir*1.25, .42), uFull*.85); hot = mix(hot, mix(vec3(1.,.90,.66), ir, .22), uFull); bright *= 1.+.45*uFull; }
  tint = mix(tint, mix(vec3(1.,.62,.22), vec3(1.,.13,.05), smoothstep(.25,.95,heat)), min(heat*1.6,1.)); hot = mix(hot, vec3(1.,.55,.25), heat*.8); bright *= 1.+heat*(.9+.7*sin(uTime*38.+s*5.)*heat);
  vec3 C = vec3(0.);
#if CORE
  C = hot*exp(-g*g)*bright*live*dim;
  // two threads round the core: in front, behind
  float am = .047*taper*ends*uWide*(1.+.35*uFull), tw = s*5.2 - uTime*.55, ws = max(.0066*uWide, px*.60); float da = sx-am*sin(tw), db = sx+am*sin(tw);
  C += tint*(exp(-sq(da/ws))*(.62+.38*cos(tw)) + exp(-sq(db/ws))*(.62-.38*cos(tw)))*(1.35-.45*u)*live*ends*step(abs(h0-.5),.62);
#endif
  C += tint*(.70*exp(-x/(.028*uWide)) + .15*exp(-x/(.085*uWide)))*(1.-.45*u)*(.75+.35*live)*(1.+.8*uFull+1.6*heat)*smoothstep(vE,vE*.35,x);
#if CORE
  if (uFull > .001) C += vec3(1.,.95,.8)*pow(wn(s*7.+uTime*9., 21., 4096.),14.)*exp(-x/.030)*4.*uFull;
#endif
  if (uFire.x > .004 && s < uFire.y) {                  // flames, blown back along the way you came
    float z = s/uFire.y, k = 1.-z, n1 = wn(s*2.3 - uTime*7. , sx*7. + 40., 4096.), n2 = wn(s*5.4 - uTime*13., sx*13. + 80., 4096.); float fw = (.055 + .30*k*smoothstep(-.12,.25,s))*(.45+.95*n1), f = clamp(1.15 - x/fw - (1.-n2)*(.30+.55*z), 0., 1.); f *= f;
    C = max(C, mix(mix(vec3(1.,.22,.05), vec3(1.,.62,.20), smoothstep(.02,.40,f)), vec3(1.,.95,.82), smoothstep(.45,.95,f))*f*(.9+1.5*k)*k*uFire.x); }
  if (uBlade > .001) { float bw = (.034*taper+.004)*smoothstep(0.,.35,uLen-s), y = sx/bw, wb = max(px*.8/bw,.10); vec3 ice = vec3(.60,.80,1.25), K = vec3(.92,1.,1.12)*smoothstep(1.+wb,1.-wb,abs(y))*(1.1+1.0*smoothstep(-.2,1.,y))*(.75+.35*live) + vec3(1.,1.03,1.08)*exp(-sq((y-.92)/max(wb,.22)))*3.4 + ice*exp(-x/.050)*.62 + ice*exp(-x/.15)*.14*smoothstep(vE,vE*.35,x); C = mix(C, K, uBlade); }
  if (uHotEnd > 0.) C += vec3(1.,.42,.12)*exp(-(s-uFrom)*3.)*(3.*exp(-g*g*.3)+exp(-x/.06))*uHotEnd;
  C *= smoothstep(uFrom-.02,uFrom+.05,s)*(1.-smoothstep(uTo-.25,uTo,s));
  o = vec4(C*uGain, 0.);
}`;
    this.glow = mesh(this.gg, brightest(copyMat(frame, this.u, this.cp, vs(SUB, '.30 + .14*min(uFull+ht,1.) + .42*fr'), fs(false))), order); this.core = mesh(this.gc, brightest(copyMat(frame, this.u, this.cp, vs(1, '.080*max(uWide,.8)'), fs(true))), order);
    this.group.add(this.glow, this.core);
  }
  show(on: boolean): void { const n = on ? this.strand.n : 0; const b = this.strand.box, k = this.cp.cover(b[0]!, b[1]!, b[2]!, b[3]!, 0.5); this.group.visible = n > 1; this.gc.instanceCount = Math.max(1, n - 1) * k; this.gg.instanceCount = Math.max(1, Math.ceil((n - 1) / SUB)) * k; this.u.uLen.value = Math.max(this.strand.len, 0.01); }
}
