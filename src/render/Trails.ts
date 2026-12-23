import * as THREE from 'three';
import { ROUND, type LightView, type View } from '../core/types';
import { COLORS, LINE_FS, LINE_VS, NOISE } from './glsl';
import { mesh, quadGeo, sceneMat, stripGeo, type Frame } from './util';

const W = 1024, HZ = 60;
export const ROWS = 34; // you, rose, 32 echoes
const VEC = Array.from({ length: ROWS }, () => 0);

/** Position of the light in row uniforms: uRow = hue, alpha, z of the head, speed; uHead = x, y, corona seed, you. */
const HIST = /* glsl */ `
uniform sampler2D uHist; uniform int uG; uniform float uF; uniform vec4 uRow[${ROWS}]; uniform vec4 uHead[${ROWS}]; uniform float uZs;
vec4 raw(int i, int row){ return texelFetch(uHist, ivec2((uG + i + ${W * 4}) & ${W - 1}, row), 0); }
vec4 hist(float age, int row){            // age in samples, Catmull-Rom
  float x = uF - age; float fl = floor(x); float f = x - fl; int i = int(fl);
  vec4 a = raw(i-1,row), b = raw(i,row), c = raw(i+1,row), d = raw(i+2,row);
  vec4 r; float f2 = f*f, f3 = f2*f;
  r.xyz = .5*(2.*b.xyz + (c.xyz-a.xyz)*f + (2.*a.xyz-5.*b.xyz+4.*c.xyz-d.xyz)*f2 + (3.*b.xyz-a.xyz-3.*c.xyz+d.xyz)*f3);
  r.w = mix(b.w, c.w, f);
  // never interpolate across a jump
  if (min(b.w,c.w) <= 0.) r.xyz = f < .5 ? b.xyz : c.xyz;
  return r;
}
vec3 lift(vec4 h, float age, int row){ return vec3(h.xy, uRow[row].z - age/${HZ}.*uZs); }
`;

export class Trails {
  readonly group = new THREE.Group();
  readonly kal: THREE.Mesh; readonly imprint: THREE.Mesh;
  private data = new Float32Array(W * ROWS * 4);
  private tex: THREE.DataTexture;
  private px = new Float32Array(ROWS); private py = new Float32Array(ROWS); private arc = new Float32Array(ROWS);
  private seen = new Float32Array(ROWS).fill(-1e9); private brk = new Int8Array(ROWS); private al = new Float32Array(ROWS);
  private live = new Uint8Array(ROWS); private lp = new Float32Array(ROWS); private was = 1;
  private clock = 0; private g = 0;
  private silkGeo: THREE.InstancedBufferGeometry; private strandGeo: THREE.InstancedBufferGeometry;
  private impGeo: THREE.InstancedBufferGeometry; private headGeo: THREE.InstancedBufferGeometry;
  readonly u = {
    uHist: { value: null as THREE.Texture | null }, uG: { value: 0 }, uF: { value: 0 }, uZs: { value: 0 },
    uRow: { value: VEC.map(() => new THREE.Vector4(-9, 0, 0, 0)) }, uHead: { value: VEC.map(() => new THREE.Vector4()) },
    uImp: { value: 1 }, uKal: { value: 0 }, uShow: { value: 1 }, uRoundT: { value: 0 }, uRose: { value: 0 }, uBack: { value: 0 },
    uMot: { value: VEC.map(() => new THREE.Vector4(1, 0, 0, 0)) }, uWarm: { value: 0 }, uCharge: { value: 1 }, uPing: { value: 9 },
  };

  constructor(frame: Frame) {
    this.tex = new THREE.DataTexture(this.data, W, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.u.uHist.value = this.tex;
    const N = 260, LEN = 2.3 * HZ;
    // weave: phase is fixed to the ground, so the wave stands where it was flown
    const WEAVE = /* glsl */ `
float env(float u, float sp){ return .105*smoothstep(0.,.16,u)*pow(1.-u,.55)*smoothstep(.4,3.2,sp)*(1.-.88*smoothstep(7.,18.,sp)); }
void frameAt(float age, int row, out vec4 h, out vec2 n, out float sp){
  h = hist(age,row); vec4 a = hist(age+1.6,row), b = hist(max(age-1.6,0.),row);
  vec2 d = b.xy-a.xy; float l = length(d); n = l > 1e-4 ? vec2(-d.y,d.x)/l : vec2(0.); float span = age < 1.6 ? age+1.6 : 3.2; sp = l/span*${HZ}.;
  if (min(a.w,b.w) <= 0.) sp = 0.;
}
`;
    const silk = sceneMat(frame, this.u, HIST + COLORS + WEAVE + /* glsl */ `
in vec2 aV; out float vV, vA; out vec3 vC; uniform float uRose, uWarm;
void main(){
  int row = gl_InstanceID; float u = aV.x/${N - 1}.; float L = uRow[row].x < -1.5 ? ${LEN}. : 26. + 40.*uRow[row].w; float age = (u*u*.35 + u*.65)*L;
  vec4 h; vec2 n; float sp; frameAt(age,row,h,n,sp);
  float k = h.z*2.35; float amp = env(u,sp);
  vec3 P = lift(h,age,row); P.xy += n*amp*sin(k)*aV.y*1.0;
  vV = aV.y; vec4 R = uRow[row]; vC = R.x < -1.5 ? mix(mix(WHITE, vec3(1.,.74,.40), uWarm*smoothstep(0.,.6,u)), ROSE, uRose) : hueCol(R.x);
  vA = h.w*R.y*pow(1.-u,1.5-.5*uWarm)*smoothstep(.02,.2,u)*(R.x<-1.5 ? .26+.42*uWarm : .10*R.w*R.w)*(1.-.9*smoothstep(9., 22., sp)*(1.-exp(-age/13.)));
  gl_Position = uVP*vec4(P,1.);
}`, /* glsl */ `
in float vV, vA; in vec3 vC; uniform float uShow; void main(){
  float x = vV*4.5; float d = abs(fract(x)-.5); float w = fwidth(x);
  float th = smoothstep(.5-1.1*w, .5, d)*clamp(.45/max(w,.05),0.,1.);
  o = vec4(vC*vA*(.20 + .85*th)*uShow, 0.); }`);
    this.silkGeo = stripGeo(N, ROWS);
    const silkMesh = mesh(this.silkGeo, silk, 10);

    const strandVS = (kal: boolean) => HIST + COLORS + WEAVE + LINE_VS + /* glsl */ `
in vec2 aV; out vec3 vC; uniform float uShow, uKal, uRose, uWarm;
vec3 pt(float u, int row, float s, out float w, out float sp){
  float L = uRow[row].x < -1.5 ? ${LEN}. : 26. + 40.*uRow[row].w; float age = (u*u*.35 + u*.65)*L; vec4 h; vec2 n; frameAt(age,row,h,n,sp); w = h.w;
  float amp = env(u,sp); vec3 P = lift(h,age,row);
  P.xy += n*amp*sin(h.z*2.35)*s; return P;
}
void main(){
  ${kal ? 'int row = 0; float s = 0.; float copy = float(gl_InstanceID+1);' : 'int row = gl_InstanceID/3; float s = float(gl_InstanceID%3)-1.;'}
  float u = aV.x/${N - 1}., e = .0036, w0, w1, sp, q;
  vec3 a = pt(min(u+e,1.),row,s,w0,q), b = pt(u,row,s,w1,sp), c = pt(max(u-e,0.),row,s,w0,q);
  ${kal ? `float an = copy*TAU/max(uKal,1.); mat2 M = mat2(cos(an),sin(an),-sin(an),cos(an)); a.xy=M*a.xy; b.xy=M*b.xy; c.xy=M*c.xy;` : ''}
  vec4 R = uRow[row]; bool you = R.x < -1.5; bool mid = abs(s) < .5;
  float taper = 1.-u;
  float sg = mid ? mix(.7,${kal ? 1.35 : 2.2},taper*taper) : .8; if (!you) sg *= .62 + .2*R.w;
  gl_Position = lineClip(a,b,c,aV.y,sg);
  vC = hueCol(R.x); vec3 tint = you ? mix(vec3(.62,.93,1.), vec3(.42,.62,1.), u) : vC;
  if (you) tint = mix(tint, mix(vec3(1.,.86,.60), vec3(1.,.42,.10), pow(u,.6)), uWarm*.8)*(1.+.25*uWarm);
  if (you) tint = mix(tint, mix(vec3(1.,.40,.52), vec3(1.,.14,.40), u), uRose);
  float br = mid ? (you ? 2.3 : 1.35)*pow(taper,2.2) + .16*taper : (you ? .60 : .42)*pow(taper,1.35)*smoothstep(.03,.2,u);
  if (you) br *= 1. + uWarm*(mid ? .35 : 1.1);
  float ag = (u*u*.35 + u*.65)*(you ? ${LEN}. : 60.); br *= mix(1., .10 + .90*exp(-ag/13.), smoothstep(9., 22., sp));   // where you leapt, the streak has said it: the trail lets go of it soon
  if (!you) br *= mid ? .16 + .62*R.w : .5*R.w*R.w;
  if (you) vC = mix(vC, vec3(1.,.50,.60), uRose*.85);
  vC = mix(tint, vC, mid ? taper*taper : 0.)*br*w1*R.y*uShow;
  ${kal ? 'vC *= mix(vec3(.20,.75,.9), vec3(.45,.3,1.), u)*.36*smoothstep(0.,.10,u); if (copy > uKal-.5) vC *= 0.;' : ''}
}`;
    const lineFS = LINE_FS + `in vec3 vC; void main(){ o = vec4(vC*lineI(), 0.); }`;
    this.strandGeo = stripGeo(N, ROWS * 3);
    const strands = mesh(this.strandGeo, sceneMat(frame, this.u, strandVS(false), lineFS), 11);
    this.kal = mesh(stripGeo(N, 15), sceneMat(frame, this.u, strandVS(true), lineFS), 11);

    // the round so far, kept as a breath on glass
    const NI = 720;
    const imp = sceneMat(frame, this.u, HIST + COLORS + LINE_VS + /* glsl */ `
in vec2 aV; out vec3 vC; uniform float uImp, uShow, uRoundT, uRose, uBack;
void main(){ int row = gl_InstanceID; float u = aV.x/${NI - 1}.; float age = u*${ROUND * HZ}.;
  vec4 a = hist(age+1.,row), b = hist(age,row), c = hist(max(age-1.,0.),row);
  gl_Position = lineClip(lift(a,age+1.,row), lift(b,age,row), lift(c,age-1.,row), aV.y, 1.25);
  vec4 R = uRow[row]; vC = R.x < -1.5 ? mix(vec3(.40,.66,.86), ROSE, uRose) : hueCol(R.x);
  // drawn only while time runs back: the way flown, being wound in; beads of light race along it to the head
  float old = smoothstep(0., .25, age/${HZ}. - uRoundT); float bead = pow(.5+.5*cos(age*.105 + uTime*26.), 10.);
  vC *= (R.x < -1.5 ? 1. : .35)*(.42 + 1.5*bead + 1.6*exp(-age/26.))*b.w*R.y*uImp*uShow*(1.-old);
}`, lineFS);
    this.impGeo = stripGeo(NI, ROWS);
    const impMesh = this.imprint = mesh(this.impGeo, imp, 10.5);

    // the light itself
    const head = sceneMat(frame, this.u, HIST + COLORS + /* glsl */ `
in vec2 aV; out vec2 p; flat out vec4 vR; flat out vec4 vH, vM; flat out vec3 vC; uniform vec4 uMot[${ROWS}];
void main(){ int row = gl_InstanceID; vR = uRow[row]; vH = uHead[row]; vC = hueCol(vR.x); vM = uMot[row];
  float S = vR.x < -1.5 ? 1.5 : 1.05; p = aV*S; if (vR.y <= 0. || vH.w <= .001) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float lp = vM.z; vec2 w = p; if (lp > .001) { vec2 d = vM.xy; float a = dot(p,d), b = dot(p,vec2(-d.y,d.x)); a *= a < 0. ? 1.+2.4*lp : 1.+.25*lp; b *= 1.-.42*lp; w = d*a + vec2(-d.y,d.x)*b; }   // in a leap the light is drawn out behind itself
  gl_Position = uVP*vec4(vec3(vH.xy, vR.z) + (uCamRight*w.x + uCamUp*w.y), 1.); }`, NOISE + /* glsl */ `
in vec2 p; flat in vec4 vR; flat in vec4 vH, vM; flat in vec3 vC; uniform float uShow, uRose, uWarm, uCharge, uPing;
float orbit(vec2 q, float a, float e, float R, float px){ float c = cos(a), s = sin(a); q = vec2(c*q.x+s*q.y, (-s*q.x+c*q.y)/e); float l = length(q);
  float d = (l-R)/max(length(vec2(q.x,q.y/e))/max(l,1e-4),1.); float x = d/(px*.85); return exp(-x*x); }
void main(){
  float r = length(p), a = atan(p.y,p.x), px = fwidth(p.x); bool you = vR.x < -1.5; float fo = you ? 1. : vR.w; float k = you ? 1. : .34 + .30*fo;
  float t = uFlow + vH.z*7.;
  float core = exp(-r*r/(.0034*k))*(you ? 10. : 1.3 + 2.6*fo) + exp(-r*r/(.013*k))*(you ? 1.3 : .10 + .42*fo);
  vec2 q = vec2(cos(a),sin(a));
  float n = vnoise(q*3.1 + vec2(t*.55, r*3.-t*.7)) * .6 + vnoise(q*9. + vec2(-t*.4, r*5.+t*.5))*.4;
  float fine = vnoise(q*34. + vec2(t*.3, r*2.)); 
  float reach = (.17 + .20*n)*k*(1.+.25*uPulse+.3*uSwell*float(you))*(you ? 1.+.45*uWarm : 1.);
  float cor = exp(-r/reach*2.1)*(.35+.9*fine*fine)*(you ? .95 : .38*fo);
  float halo = exp(-r*(you ? 3.6 : 5.))*.055*smoothstep(1.5,.5,r/k)*(you ? 1.25 : fo);
  float orb = 0.;
  float R0 = .27*k;
  orb += orbit(p, t*.45, .38, R0, px)*(.35+.65*pow(.5+.5*sin(a*1.-t*2.6),3.));
  if (you) { orb += orbit(p, -t*.37+2.1, .42, R0*1.12, px)*(.3+.7*pow(.5+.5*sin(a+t*2.1),3.)); orb += orbit(p, t*.29+4.2, .36, R0*1.24, px)*.45; }
  vec3 cool = you ? mix(vec3(.50,.80,1.), vec3(1.,.26,.42), uRose) : vC;
  if (you) cool = mix(cool, vec3(1.,.72,.36), .62*uWarm*(1.-uRose));
  vec3 c = mix(vC, vec3(1.), you ? .4 : .5)*core + cool*(cor*(you ? 1.+.5*uWarm : 1.) + halo) + cool*orb*(you ? .55*(.25+.75*uCharge) : .20*fo*fo);
  if (you) { // the leap gathers: an arc closes round the light, and rings softly when it is whole
    float s = mod(.25 - a/TAU + 1., 1.), low = smoothstep(1., .96, uCharge), x = (r-.43)/(px*.95); low *= 1.-smoothstep(0.,.25,vM.z);
    c += mix(cool, vec3(1.), .5)*exp(-x*x)*low*(step(s, uCharge)*.95 + .13);
    float R = .43 + .10*uPing, y = (r-R)/(px*(1.1+3.*uPing)); c += cool*exp(-y*y)*1.3*exp(-uPing*11.)*step(uPing, 1.)*(1.-smoothstep(0.,.25,vM.z)); c *= .62 + .38*uCharge; }
  if (vM.w > .001) { float f = vnoise(vec2(uTime*23., vH.z*3.)); c = mix(c, vec3(dot(c, vec3(.33)))*(.12 + .75*smoothstep(.35,.75,f)), min(vM.w*1.3, 1.)); }
  float hush = you ? .72*exp(-r*r/.16) : 0.;            // round you the world falls silent
  o = vec4(c*vH.w*uShow, hush*vH.w*uShow);
}`);
    this.headGeo = quadGeo(ROWS);
    const heads = mesh(this.headGeo, head, 14);
    this.group.add(impMesh, silkMesh, strands, this.kal, heads);
  }

  /** z of light i when time is shown as depth is supplied by the caller through zOf. */
  update(view: View, dt: number, zs: number, soloYou: boolean): void {
    const u = this.u; const prev = this.clock; this.clock += dt;
    // while time runs back nothing is written: the clock itself is wound back along what was recorded
    const back = view.rewind > 0 && !soloYou;
    if (back && !this.winding) { this.winding = true; this.from = prev; this.fromBeat = view.beat; }
    else if (!back && this.winding) { this.winding = false; this.clock = prev; for (let r = 0; r < ROWS; r++) this.seen[r] = Math.min(this.seen[r]!, prev - dt); this.arcKeep(prev); }
    if (back) this.clock = this.from - Math.max(0, ((this.fromBeat - view.beat) / 16) * ROUND);
    const x = this.clock * HZ, g = Math.floor(x), g0 = back ? g : this.winding ? this.g : Math.min(this.g, g);
    this.live.fill(0);
    let echo = 0; const n = view.lights.length;
    for (let i = 0; i < n; i++) {
      const l = view.lights[i]!;
      let row: number;
      if (l.hue === -2 || (i === n - 1 && l.hue < -1)) row = 0;
      else if (l.hue === -1) row = this.live[1] ? 2 + (echo++ % (ROWS - 2)) : 1;
      else row = 2 + (echo++ % (ROWS - 2));
      if (i === n - 1 && row === 1) row = 0; // chamber V: you are the rose light
      if (soloYou && row !== 0) continue;
      if (back) { this.px[row] = l.pos.x; this.py[row] = l.pos.y; this.live[row] = 1; this.seen[row] = this.clock; } else this.write(row, l, prev, dt, g0, g);
      const z = (Math.min(i, n - 1) * ROUND + (view.beat / 16) * ROUND) * zs;
      const R = u.uRow.value[row]!, H = u.uHead.value[row]!;
      R.set(l.hue, 1, z, l.hue < -1.5 || row === 0 ? 1 : Math.min(Math.max(l.focus, 0), 1)); H.set(l.pos.x, l.pos.y, row * 1.7, row === 0 ? 1 : 0);
      this.headAlpha[row] = l.alpha;
      const M = u.uMot.value[row]!, sp = Math.hypot(l.vel.x, l.vel.y); if (sp > 0.5) { M.x = l.vel.x / sp; M.y = l.vel.y / sp; } M.z += (Math.min(1, l.leap > 0 ? 0.45 + 0.55 * l.leap : 0) - M.z) * (1 - Math.exp(-dt * (l.leap > 0 ? 60 : 16))); M.w = l.daze || 0;
    }
    for (let row = 0; row < ROWS; row++) if (!this.live[row]) {
      if (!back && this.clock - this.seen[row]! < 12) { this.fill(row, g0 + 1, g + 3, this.px[row]!, this.py[row]!, 0); this.brk[row] = 2; this.headAlpha[row] = 0; }
      else u.uRow.value[row]!.y = 0;
    }
    const ch = Math.min(1, Math.max(0, view.charge ?? 1)); if (ch >= 1 && this.was < 1) u.uPing.value = 0; else u.uPing.value += dt; this.was = ch; u.uCharge.value = view.phase === 'play' ? ch : 1;
    this.g = g; u.uG.value = g; u.uF.value = x - g; u.uZs.value = zs;
    u.uRoundT.value = (view.beat / 16) * ROUND;
    for (let row = 0; row < ROWS; row++) u.uHead.value[row]!.w = this.headAlpha[row]!;
    this.tex.needsUpdate = true;
  }
  private headAlpha = new Float32Array(ROWS); private winding = false; private from = 0; private fromBeat = 0;
  private arcKeep(t: number): void { const i = Math.floor(t * HZ) & (W - 1); for (let r = 0; r < ROWS; r++) this.arc[r] = this.data[(r * W + i) * 4 + 2]!; }

  private fill(row: number, a: number, b: number, x: number, y: number, w: number): void {
    const d = this.data; if (b - a > W) a = b - W;
    for (let i = a; i <= b; i++) { const o = (row * W + (i & (W - 1))) * 4; d[o] = x; d[o + 1] = y; d[o + 2] = this.arc[row]!; d[o + 3] = w; }
  }

  private write(row: number, l: LightView, prev: number, dt: number, g0: number, g: number): void {
    const d = this.data, x = l.pos.x, y = l.pos.y; let px = this.px[row]!, py = this.py[row]!;
    const dist = Math.hypot(x - px, y - py);
    const fresh = this.clock - this.seen[row]! > 0.12 + dt;
    const leaping = l.leap > 0 || this.lp[row]! > 0; this.lp[row] = l.leap || 0;
    const jump = dist > (leaping ? 9 : Math.max(0.9, dt * 60));
    if (fresh || jump) {
      if (fresh) this.fill(row, g0 - W + 8, g0, x, y, 0);
      else for (let i = g0 - 1; i <= g0; i++) d[(row * W + (i & (W - 1))) * 4 + 3] = 0;
      px = x; py = y; this.brk[row] = 2;
    }
    const s0 = this.arc[row]!, ds = fresh || jump ? 0 : dist;
    const a = Math.max(l.alpha, 0.002);
    for (let i = g0 + 1; i <= g; i++) {
      const f = dt > 0 ? Math.min(1, Math.max(0, (i / HZ - prev) / dt)) : 1;
      const o = (row * W + (i & (W - 1))) * 4;
      d[o] = px + (x - px) * f; d[o + 1] = py + (y - py) * f; d[o + 2] = s0 + ds * f;
      d[o + 3] = this.brk[row]! > 0 ? (this.brk[row]!--, 0) : a;
    }
    this.arc[row] = s0 + ds;
    // extrapolate so that the curve runs through the head
    const vx = dt > 0 ? (x - px) / dt : 0, vy = dt > 0 ? (y - py) / dt : 0, vs = dt > 0 ? ds / dt : 0;
    for (let j = 1; j <= 3; j++) {
      const e = (g + j) / HZ - this.clock; const o = (row * W + ((g + j) & (W - 1))) * 4;
      d[o] = x + vx * e; d[o + 1] = y + vy * e; d[o + 2] = this.arc[row]! + vs * e; d[o + 3] = this.brk[row]! > 0 ? 0 : a;
    }
    this.px[row] = x; this.py[row] = y; this.seen[row] = this.clock; this.live[row] = 1;
  }
}
