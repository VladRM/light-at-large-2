import * as THREE from 'three';
import { mesh, sceneMat, stripGeo, type Frame } from '../../render/util';
import { Batch, type RGB } from './batch';
import { TILE, nearX, nearY } from './tile';

const LEN = 28, ROWS = 160, STEP = 0.022;
/** Where every body has just been. Each point remembers what it was then: 0 dark, 1 you, 2 falling. */
export class Trails {
  readonly mesh: THREE.Mesh; private b: Batch; private data = new Float32Array(LEN * ROWS * 4); private tex: THREE.DataTexture; private acc = 0; private shift = false; private uStep = { value: new THREE.Vector2(12, 7.2) };
  constructor(frame: Frame, order: number) {
    this.tex = new THREE.DataTexture(this.data, LEN, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true;
    const g = stripGeo(64, ROWS); this.b = new Batch(g, ['iA', 'iB'], ROWS, () => 2.6, false, true);
    this.mesh = mesh(g, sceneMat(frame, { uH: { value: this.tex }, uStep: this.uStep }, /* glsl */ `
in vec2 aV; in vec4 iA, iB; uniform sampler2D uH; uniform vec2 uStep; out vec2 vQ; out vec3 vC; out float vA;
vec4 pt(int i){ return texelFetch(uH, ivec2(clamp(i,0,${LEN - 1}), int(iA.x)), 0); }
vec4 at(float s){ float i = floor(s), f = s-i; int k = int(i); vec4 a = pt(k-1), b = pt(k), c = pt(k+1), d = pt(k+2);
  vec4 r = .5*(2.*b + (c-a)*f + (2.*a-5.*b+4.*c-d)*f*f + (3.*b-a-3.*c+d)*f*f*f); r.w = mix(b.w,c.w,f); return r; }
void main(){
  float u = aV.x/63.; float s = u*${LEN - 1}.; vec4 h = at(s); vec2 t = at(max(s-.35,0.)).xy - at(min(s+.35,${LEN - 1}.)).xy; float l = length(t); t = l > 1e-4 ? t/l : vec2(0.,1.);
  float light = clamp(h.w,0.,1.), fall = clamp(h.w-1.,0.,1.); float k = 1.-u;
  float w = iA.y*mix(mix(.92*k, .62*pow(k,1.4), light), .34*pow(k,.7)+.03, fall);
  float px = .8*uUnit/uPx; float dim = min(w/px,1.); w = max(w,px);
  float mv = smoothstep(.002,.03,l);
  vC = mix(vec3(1.,.86,.66)*1.5*pow(k,2.3), iB.rgb*3.4*pow(k,1.15), fall)*light*dim*mv*iA.z;
  vA = .62*pow(k,1.5)*(1.-light)*mv*iA.z*iA.w; vQ = vec2(aV.y*1.6, u);
  if (iB.a != 0.) { float j = floor(iB.a/100.+.5); h.xy += vec2(iB.a-100.*j, j)*uStep; }   // the same one, elsewhere
  gl_Position = uVP*vec4(h.xy + vec2(-t.y,t.x)*aV.y*w*1.6, 0., 1.); gl_Position.z = 0.;
}`, /* glsl */ `in vec2 vQ; in vec3 vC; in float vA; void main(){ float x = vQ.x*vQ.x; o = vec4(vC*(exp(-x*2.6)*.6 + exp(-x*22.)), vA*smoothstep(1.6,.2,abs(vQ.x))); }`), order);
  }
  begin(dt: number): void { this.b.begin(); this.acc += dt; this.shift = this.acc >= STEP; if (this.shift) this.acc = Math.min(this.acc - STEP, STEP); }
  reset(row: number, x: number, y: number, w: number): void { const o = row * LEN * 4; for (let i = 0; i < LEN; i++) { this.data[o + i * 4] = x; this.data[o + i * 4 + 1] = y; this.data[o + i * 4 + 2] = 0; this.data[o + i * 4 + 3] = w; } }
  put(row: number, x: number, y: number, w: number, r: number, alpha: number, dark: number, c: RGB): void {
    const d = this.data, o = row * LEN * 4; if (TILE.on) { const ex = x - d[o]!, ey = y - d[o + 1]!, jx = ex - nearX(ex), jy = ey - nearY(ey); if (jx !== 0 || jy !== 0) for (let i = 0; i < LEN; i++) { d[o + i * 4]! += jx; d[o + i * 4 + 1]! += jy; } } // it went round the world: its past comes along
    if (Math.hypot(d[o]! - x, d[o + 1]! - y) > 1.8) this.reset(row, x, y, w);
    if (this.shift) d.copyWithin(o + 4, o, o + (LEN - 1) * 4);
    d[o] = x; d[o + 1] = y; d[o + 3] = w; this.b.from(x, y).set(0, row, r, alpha, dark).set(1, c[0], c[1], c[2], 0).next();
  }
  end(): void { this.uStep.value.set(TILE.sx, TILE.sy); this.tex.needsUpdate = true; this.b.end(this.mesh); }
}
export const ROWS_MAX = ROWS;
