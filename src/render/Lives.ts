import * as THREE from 'three';
import { ROUND, SAMPLE_HZ, type Life } from '../core/types';
import { COLORS, LINE_FS, LINE_VS, NOISE } from './glsl';
import { mesh, quadGeo, sceneMat, stripGeo, type Frame } from './util';

export const PER = ROUND * SAMPLE_HZ; // 720 steps per life
const MAXL = 48, PTS = 481;
export const LINE_LEN = 92;
export const GAL_Z = LINE_LEN / 2, GAL_R = 20;
const STARS = 76000;
/** three box passes: a flight without its hurry, for the lace of the rosette */
const pre = new Float64Array(PER + 1), tmp = new Float32Array(PER);
function soften(a: Float32Array, w = 24): void {
  const n = a.length;
  for (let p = 0; p < 3; p++) {
    for (let i = 0; i < n; i++) pre[i + 1] = pre[i]! + a[i]!;
    for (let i = 0; i < n; i++) { const lo = i - w, hi = i + w, l = Math.max(lo, 0), h = Math.min(hi, n - 1); tmp[i] = (pre[h + 1]! - pre[l]! + (l - lo) * a[0]! + (hi - h) * a[n - 1]!) / (2 * w + 1); }
    a.set(tmp);
  }
}

/**
 * All the lives as one line. The same vertices are, in turn, a rosette of petals round the hole, a tower in time,
 * one long line, and the arms of a spiral galaxy. Everything between is a continuous morph.
 */
export class Lives {
  readonly mesh: THREE.Mesh; readonly silk: THREE.Mesh; readonly stars: THREE.Mesh; readonly gas: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry; private silkGeo: THREE.InstancedBufferGeometry;
  private data = new Float32Array(PER * MAXL * 4); private tex: THREE.DataTexture;
  private petal = new Float32Array(PER * MAXL * 4); private petalTex: THREE.DataTexture;
  private cached: Life[] = []; count = 0; fold = 1;
  private plan = 1; private wasFinale = false; private fresh = 1;
  readonly u = {
    uPath: { value: null as THREE.Texture | null }, uPetal: { value: null as THREE.Texture | null }, uCount: { value: 1 }, uFold: { value: 1 }, uRos: { value: 0 }, uZ: { value: 0 },
    uT: { value: 0 }, uUnf: { value: 0 }, uGal: { value: 0 }, uFade: { value: 1 }, uSwirl: { value: 0 }, uCz: { value: GAL_Z }, uPlane: { value: new THREE.Matrix3() }, uGain: { value: 0 }, uPlay: { value: 0 }, uPlan: { value: 1 }, uNew: { value: new THREE.Vector2(0, 1) }, uSpin: { value: 0 },
  };

  constructor(frame: Frame) {
    this.tex = new THREE.DataTexture(this.data, PER, MAXL, THREE.RGBAFormat, THREE.FloatType); this.u.uPath.value = this.tex;
    this.petalTex = new THREE.DataTexture(this.petal, PER, MAXL, THREE.RGBAFormat, THREE.FloatType); this.u.uPetal.value = this.petalTex;
    this.geo = stripGeo(PTS, 0); this.silkGeo = stripGeo(PTS, 0);
    const PLACE = COLORS + /* glsl */ `
uniform sampler2D uPath, uPetal; uniform float uCount, uFold, uRos, uZ, uT, uUnf, uGal, uFade, uSwirl, uGain, uPlay, uSpin, uPlan; uniform mat3 uPlane; uniform vec2 uNew;
const float PER = ${PER}.;
vec4 at(float i){ i = clamp(i, 0., uCount*PER-1.); float k = floor(i/PER); return texelFetch(uPath, ivec2(int(i-k*PER), int(k)), 0); }
vec4 path(float g){ float b = floor(g), f = g-b; vec4 A=at(b-1.),B=at(b),C=at(b+1.),D=at(b+2.);
  vec4 r = .5*(2.*B+(C-A)*f+(2.*A-5.*B+4.*C-D)*f*f+(3.*B-A-3.*C+D)*f*f*f); r.w = B.w; return r; }
vec4 pet(float i){ i = clamp(i, 0., uCount*PER-1.); float k = floor(i/PER); return texelFetch(uPetal, ivec2(int(i-k*PER), int(k)), 0); }
vec4 petal(float g){ float b = floor(g), f = g-b; vec4 A=pet(b-1.),B=pet(b),C=pet(b+1.),D=pet(b+2.); return .5*(2.*B+(C-A)*f+(2.*A-5.*B+4.*C-D)*f*f+(3.*B-A-3.*C+D)*f*f*f); }
const float GR = 20., WIND = 2.55; uniform float uCz;
#define GC vec3(0.,0.,uCz)
/** Where a point belongs in the galaxy: radius, angle, height. Lives run out along one arm and back along the next. */
vec3 armAt(float g, float copy, out float q){
  float K = uCount*PER, k = floor(min(g, K-1.)/PER), l = clamp((g-k*PER)/PER, 0., 1.), A = clamp(uCount, 2., 4.);
  bool inward = mod(uCount-1.-k, 2.) < .5; q = inward ? 1.-l : l;
  float id = k*17.+copy*3.7; vec4 h = fract(sin(vec4(id, id+1.3, id+2.9, id+4.1)*vec4(12.989,78.233,37.719,93.989))*43758.5453); vec2 n = h.xy+h.zw-1.;
  float own = copy < .5 ? 0. : 1., rr = (.045 + .955*pow(q, .88))*(1. + own*n.x*.13*q);
  float base = k*TAU/A + TAU/A*.5*(smoothstep(.90, 1., l) - smoothstep(.10, 0., l));    // half way to the neighbour where the line turns round
  base += own*n.y*.62 + (mod(floor(k/A),2.)-.5)*.16;
  return vec3(rr*GR, base - WIND*log(rr/.045), own*(h.z-.5)*.5*(1.-.6*q));
}
vec3 toGalaxy(vec3 P, float g, float copy, float s){
  float q; vec3 a = armAt(g, copy, q); vec2 own = petal(g).zw*(.13 + .05*sin(copy*2.4))*smoothstep(.02,.35,q);   // the flight still trembles in its arm
  float ca = cos(a.y), sa = sin(a.y); vec2 f = vec2(ca,sa)*a.x + mat2(ca,sa,-sa,ca)*own;
  float e = clamp(uGal*1.32 - .32*(1.-s), 0., 1.); e = e*e*(3.-2.*e);                                  // the end at the hole is wound in first
  vec3 L = (P - GC)*uPlane;                                                                                          // in the axes of the disc
  float om = mix(5.4, 2.6, clamp(a.x/GR,0.,1.)), c0 = cos(om), s0 = sin(om); vec3 M = mix(L, vec3(c0*f.x+s0*f.y, -s0*f.x+c0*f.y, a.z), e);
  float t = (om + uSwirl)*e*e*e, c1 = cos(t), s1 = sin(t);
  return uPlane*vec3(c1*M.x-s1*M.y, s1*M.x+c1*M.y, M.z) + GC;
}
vec3 place(float g, float copy, float off, out vec2 dummy){
  float K = uCount*PER; float s = g/K; vec4 h = path(g); vec2 p = h.xy;
  if (off != 0.){ vec2 d = path(g+3.).xy - path(g-3.).xy; float l = length(d); if (l > 1e-4) p += vec2(-d.y,d.x)/l*off*smoothstep(0.,.12,l); }
  dummy = vec2(0.);
  float T = uT; float Rz = uRos*(copy < .5 ? step(T, .06) : 1.);   // the orbits stay orbits until they are gone; out of them the one line is drawn anew, upwards
  if (uRos > 0.){
    // the flight bent into a petal; every second copy is its mirror image
    float k = floor(min(g, K-1.)/PER), sector = floor(copy*.5), mir = mod(copy,2.) < .5 ? 1. : -1.;
    vec2 q = petal(g).xy; float turn = sector*TAU/uFold + uSpin*(mod(k,2.)*2.-1.)*(.25+.75*(k+.5)/uPlan);
    float an = q.x*mir + turn; vec2 f = vec2(cos(an), sin(an))*q.y;
    p = mix(p, f, Rz);
  }
  vec3 P = vec3(p, g/PER*uZ*T*(1.-Rz));
  if (Rz > 0.){                                               // every flight has its own plane round the hole, like the hoops of an armillary sphere
    float rr = length(p), kk = floor(min(g, K-1.)/PER), ax = .26 + kk*2.39996 + uSpin*.6, zz = 0., lean = (1.16 + .14*sin(kk*1.7))*Rz; vec2 X = vec2(cos(ax),sin(ax)), Y = vec2(-X.y,X.x);
    float u_ = dot(p, X), v_ = dot(p, Y); P = vec3(X*u_ + Y*(v_*cos(lean) - zz*sin(lean)), P.z + v_*sin(lean) + zz*cos(lean));
    p = P.xy;
  }
  if (uUnf > 0.){
    float U = uUnf; 
    float amp = mix(1., (.36 + .22*s)*(1.-.97*smoothstep(.42,.96,s)), U);
    vec2 ps = petal(g).zw; p = mix(p, ps, U); float strandN = copy < .5 ? 0. : 1.; float tw = copy*TAU/6. + s*70. + uTime*.55;
    p += vec2(cos(tw), sin(tw))*strandN*.24*U*(1.-.8*smoothstep(.8,1.,s))*(.75+.25*sin(s*31.+copy));
    vec2 way = vec2(sin(s*8.+.4 - uTime*.42), cos(s*6.4 - uTime*.31))*vec2(3.6,2.0)*smoothstep(0.,.25,s)*(1.-smoothstep(.72,1.,s))*U;
    P = vec3(p*amp + way, mix(P.z, s*${LINE_LEN}., U));
  }
  if (uGal > 0.) P = toGalaxy(P, g, copy, s);
  return P;
}
float shade(float g, float copy, out vec3 col){
  float k = floor(min(g, uCount*PER-1.)/PER), l = g - k*PER; float s = g/(uCount*PER);
  vec4 h = path(g); vec3 c = hueCol(h.w);
  float hn = at((k+1.)*PER+2.).w, hp = at(k*PER-2.).w;     // colours flow into each other where life meets life
  if (uRos > 0. && h.w > -.5){ // in the end the colours run once through the whole line
    float x = clamp(g/(uPlan*PER),0.,1.)*3.999; int i = int(x); c = mix(hueCol(float(i)), hueCol(float(i+1)), smoothstep(0.,1.,fract(x))); hn = hp = h.w; }
  float j = 42.; if (uRos < .5 || h.w < -.5) c = mix(c, .5*(c+hueCol(hn)), smoothstep(PER-j, PER, l)); if (uRos < .5 || h.w < -.5) c = mix(c, .5*(c+hueCol(hp)), smoothstep(j, 0., l));
  if (h.w < -1.5) c = mix(c, vec3(.55,.85,1.), .5);
  c = mix(c, vec3(.80,.95,1.), .30*uUnf);
  float head = uPlay*PER; float ago = mod(head-l, PER);
  float play = uPlay < 0. ? 0. : exp(-ago/70.)*.75 + exp(-ago/7.)*1.1;
  float note = h.z;
  float ros = uRos*(copy < .5 ? step(uT, .06) : 1.);
  float base = mix(.40, .125, ros);
  float a = base + note*mix(1.0,.10,ros)*(1.+2.*exp(-ago/30.)) + play*mix(1.9,.85,ros)*(1.-.8*uUnf);
  float run = pow(.5+.5*cos(TAU*(s*6. - uTime*.16)), 18.); float rope = copy > .5 && copy < 6.5 ? uUnf : 0.;
  a += uUnf*(copy < .5 ? .12 : 0.) + uUnf*1.1*run;
  a *= mix(1., smoothstep(4.,46.,l)*smoothstep(PER-4.,PER-46.,l), ros);
  if (copy > .5) a *= max((1.-smoothstep(.04,.46,uT))*(1.-step(.002,uUnf)), rope*.17);
  if (uRos > 0. && copy < .5 && uUnf <= 0.) { float w = (uT-.06)/.80*1.12; a *= uT < .06 ? 1.-smoothstep(0.,.05,uT) : smoothstep(w, w-.10, s)*(1. + 2.2*exp(-sq((s-w+.05)*26.))*(1.-smoothstep(.8,.9,uT))); }
  if (uGal > 0.){
    float E = smoothstep(.10, .75, uGal), q; armAt(g, copy, q);
    float want = (copy < .5 ? .34 + .8*note : .085 + .10*note)*smoothstep(1.,.80,q)*(.35+.65*smoothstep(.0,.25,q))*min(1., 14./uCount);
    vec3 cc = mix(vec3(1.,.74,.46), mix(c, vec3(.70,.86,1.), .22), smoothstep(.02,.34,q)); a = mix(a, want, E)*uFade; c = mix(c, cc, E);
  }
  if (k > uNew.x-.5) a *= uNew.y;
  col = c; return a*uGain;
}
`;
    const vs = '#define NEARMAX 1.05\n' + PLACE + LINE_VS + /* glsl */ `
in vec2 aV; out vec3 vC;
void main(){
  int L = int(uCount); int inst = gl_InstanceID; float strand = 0., copy; int life;
  if (uRos > 0.) { life = inst % L; copy = float(inst / L); } else { life = inst % L; copy = 0.; strand = float(inst / L) - 1.; }
  float g = (float(life) + aV.x/${PTS - 1}.)*PER; float st = PER/${PTS - 1}.; vec2 d;
  float w = strand == 0. ? 0. : strand*.12*sin(g*.052);
  float wa = strand == 0. ? 0. : strand*.12*sin((g-st)*.052), wc = strand == 0. ? 0. : strand*.12*sin((g+st)*.052);
  vec3 a = place(max(g-st,0.),copy,wa,d), b = place(g,copy,w,d), c = place(min(g+st,uCount*PER),copy,wc,d);
  float ros = uRos*(1.-uT);
  float sg = strand == 0. ? mix(1.15,.74,ros) : .72; sg = mix(sg, copy < .5 ? 1.1 : .72, uUnf); sg = mix(sg, copy < .5 ? 1.7 : 1.25, uGal);
  gl_Position = lineClip(a,b,c,aV.y,sg);
  float I = shade(g,copy,vC); if (strand != 0.) I *= .42;
  float gg = g/(uCount*PER); I *= smoothstep(0.,.004,gg)*smoothstep(1.,.996,gg);
  vC *= I;
}`;
    this.mesh = mesh(this.geo, sceneMat(frame, this.u, vs, LINE_FS + `in vec3 vC; void main(){ o = vec4(vC*lineI(), 0.); }`), 6.5 as number);
    // a veil hangs from the line, as an aurora hangs from its fold: the ribbon of the tower and of the unfolded line
    this.silk = mesh(this.silkGeo, sceneMat(frame, this.u, PLACE + /* glsl */ `
in vec2 aV; out vec3 vC; out float vV, vG;
void main(){ float g = (float(gl_InstanceID) + aV.x/${PTS - 1}.)*PER; vec2 d; vec3 P = place(g, 0., 0., d); float s = g/(uCount*PER);
  float v = aV.y*.5+.5; float h = mix(min(uZ*.62,3.2)*uT, 2.6 + .9*sin(s*47.) , uUnf)*(1.-smoothstep(0.,.10,uGal))*(.8+.2*sin(g*.021));
  P += mix(vec3(0.,0.,-1.), vec3(.10*sin(s*90.),1.,0.), uUnf)*h*v; P.z = max(P.z, min(0.02, P.z + h*v));
  vV = v; vG = g; float I = shade(g,0.,vC); vC *= (.35+min(I,.6))*uGain*(.5+.5*uUnf); vec4 C = uVP*vec4(P,1.); vC *= smoothstep(3.,30.,C.w)*mix(1.,.62,uUnf)*(1.-smoothstep(0.,.07,uGal)); gl_Position = C; }`, NOISE + /* glsl */ `
in vec3 vC; in float vV, vG; uniform float uUnf; void main(){
  float x = vG*.16, w = fwidth(x); float r1 = vnoise(vec2(vG*.075, uTime*.35)), r2 = vnoise(vec2(vG*.31 + 9., vV*1.5 - uTime*.5));
  float ray = mix(r1*r1*1.6, r1*r2*2.6, clamp(1.-w*1.4,0.,1.)); float fall = pow(clamp(1.-vV,0.,1.), 2.2)*smoothstep(0.,.02,vV+.01);
  o = vec4(vC*ray*fall*.20, 0.); }`), 6.4 as number);
    [this.stars, this.gas] = this.galaxy(frame, PLACE);
  }

  private galaxy(frame: Frame, PLACE: string): [THREE.Mesh, THREE.Mesh] {
    // stars: grains of the line itself. They ride on it while it winds, and spread out as it becomes an arm
    const stars = mesh(quadGeo(STARS), sceneMat(frame, this.u, NOISE + PLACE + /* glsl */ `
in vec2 aV; out vec2 vQ; flat out vec3 vC;
void main(){
  float id = float(gl_InstanceID); vec4 h = h41(id*.913+2.7), n = h41(id*1.71+55.), m = h41(id*.37+140.); float K = uCount*PER, g = h.x*K, copy = floor(h.y*18.), s = h.x;
  vec2 u1 = sqrt(-2.*log(n.xz+1e-6)); vec3 gs = vec3(u1.x*cos(TAU*n.y), u1.x*sin(TAU*n.y), u1.y*cos(TAU*n.w));
  float q; armAt(g, copy, q); bool bulge = h.z < .20, disc = h.z > .80; float G = uGal*uGal*(3.-2.*uGal);
  vec3 ex = gs*vec3(1.05,1.05,.22)*(.35+.65*q); if (disc) ex += vec3(cos(h.w*TAU), sin(h.w*TAU), 0.)*GR*.16*m.x;
  vec2 d; vec3 P = place(g, copy, 0., d) + uPlane*ex*G; if (bulge) P = mix(P, GC + uPlane*(gs*vec3(1.55,1.55,.95)*pow(m.y,.35)), G);
  vec3 col; shade(g, 0., col); float note = path(g).z*step(.55,m.x); col = mix(col, vec3(.80,.90,1.), .25+.35*m.z); col = mix(vec3(1.,.72,.44), col, bulge ? 0. : max(smoothstep(.03,.38,q), 1.-smoothstep(.3,.8,uGal)));
  if (m.w > .985 && !bulge) col = vec3(1.,.36,.52);                            // here and there a cradle of stars
  float mag = pow(m.z, 14.); vec4 C = uVP*vec4(P,1.); float proj = min(uDist/max(C.w,1.), .62)*uPx;
  float w = (.62 + 2.2*mag*mag + .7*note)*proj*2.2, dim = min(w/.8, 1.); dim *= dim; w = max(w, .8);
  float a = (.16 + .34*h.w + 2.2*mag + 1.1*note)*dim*smoothstep(.10,.80,uGal)*mix(1., smoothstep(.55,.95,uGal), bulge ? 1. : 0.)*smoothstep(4.,16.,C.w)*uFade*(bulge ? .62 : 1.)*(disc ? .5 : 1.)*(.85 + .15*sin(uTime*(.5+m.x*1.6) + m.y*50.));
  vC = col*a; vQ = aV*2.; gl_Position = C.w < 1. ? vec4(2.,2.,2.,1.) : vec4(C.xy/C.w + aV*2.*w/uHalf, 0., 1.);
}`, /* glsl */ `in vec2 vQ; flat in vec3 vC; void main(){ o = vec4(vC*exp(-dot(vQ,vQ)*1.05), 0.); }`), 6.6);
    // unresolved light, and the lanes of dust
    const gas = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform mat3 uPlane; uniform float uCz; void main(){ p = aV*26.; vec4 C = uVP*vec4(vec3(0.,0.,uCz) + uPlane*vec3(p,0.), 1.); C.z = 0.; gl_Position = C; }`, NOISE + /* glsl */ `
in vec2 p; uniform float uGal, uSwirl, uCount, uFade;
void main(){
  float r = length(p), x = r/20.; if (x > 1.28) discard; float A = clamp(uCount,2.,4.), un = atan(p.y,p.x) - uSwirl + 2.55*log(max(x,.02)/.045);
  float c = cos(uSwirl), s = sin(uSwirl); vec2 f = vec2(c*p.x+s*p.y, -s*p.x+c*p.y);
  // coordinates wound up with the arms, so that the grain follows them
  vec2 wq = vec2(cos(un), sin(un))*(1.4+2.6*x); float n1 = fbm(wq*1.7 + 3., 4), n2 = fbm(f*.42 + 9., 4), n3 = 1.-abs(2.*fbm(wq*3.3 + n2*2.2 + 20., 4)-1.);
  float ph = A*(un + (n2-.5)*.9), arm = pow(.5+.5*cos(ph), 2.2), env = exp(-x*2.5)*smoothstep(1.24,.72,x);
  vec3 cool = mix(mix(vec3(.60,.34,.95), vec3(.20,.44,1.), smoothstep(.12,.5,x)), vec3(.12,.72,.85), smoothstep(.5,1.05,x));
  vec3 col = cool*env*(.045 + 1.05*arm*(.22+1.9*n1*n1));
  col += vec3(1.,.70,.42)*(exp(-x*13.)*1.5 + exp(-x*5.2)*.26) + vec3(1.,.30,.50)*pow(n3,9.)*arm*env*.7*smoothstep(.12,.3,x);
  // dust: dark, on the inner side of every arm, torn into feathers
  float dust = pow(.5+.5*cos(ph + 1.15), 4.)*smoothstep(.40,.72,n3*.6+n1*.55)*smoothstep(.05,.16,x)*smoothstep(1.,.45,x);
  dust = clamp(dust + .35*smoothstep(.55,.8,n3)*smoothstep(.08,.2,x)*smoothstep(.8,.3,x), 0., .82);
  float k = smoothstep(.45, 1., uGal); k *= k*uFade; col = col*(1.-dust*.8) + vec3(.07,.025,.01)*dust*env;
  o = vec4(col*k, dust*min(k,1.));
}`), 6.7);
    return [stars, gas];
  }

  /** Upload the lives when the list has changed. */
  setLives(lives: Life[], finale = false): void {
    const n = Math.min(lives.length, MAXL);
    let same = n === this.cached.length; for (let i = 0; same && i < n; i++) same = this.cached[i] === lives[i];
    if (same) return;
    // your last flight joins the rosette while it is on stage: its place was kept free, it only fades in
    const joins = finale && this.wasFinale && n === this.cached.length + 1 && this.cached.every((l, i) => l === lives[i]);
    this.wasFinale = finale; if (!joins) this.plan = finale ? n + (lives[n - 1]?.chamber === 5 ? 0 : 1) : n;
    this.u.uPlan.value = Math.max(this.plan, 1); this.fresh = joins ? 0 : 1; this.u.uNew.value.set(n - 1, this.fresh);
    this.cached = lives.slice(0, n); this.count = n; this.u.uCount.value = Math.max(n, 1);
    const d = this.data;
    for (let k = 0; k < n; k++) {
      const L = lives[k]!, p = L.path, last = p.length / 2 - 1;
      for (let i = 0; i < PER; i++) {
        const o = (k * PER + i) * 4, j = Math.min(i, last); d[o] = p[j * 2]!; d[o + 1] = p[j * 2 + 1]!; d[o + 2] = 0; d[o + 3] = L.hue;
      }
      for (const b of L.rung.values()) { const c = Math.round((b / 16) * PER); for (let i = Math.max(0, c - 24); i < Math.min(PER, c + 24); i++) { const o = (k * PER + i) * 4 + 2; d[o] = Math.min(1, d[o]! + Math.exp(-((i - c) ** 2) / 42)); } }
    }
    // where one life ends the next begins: close any remaining gap softly
    const J = 40;
    for (let k = 0; k + 1 < n; k++) {
      const p = lives[k]!.path, e = Math.min(PER, p.length / 2 - 1), q = lives[k + 1]!.path;
      const dx = q[0]! - p[e * 2]!, dy = q[1]! - p[e * 2 + 1]!; if (Math.abs(dx) + Math.abs(dy) < 1e-4) continue;
      for (let i = 0; i < J; i++) {
        const s = 1 - i / J, f = 0.5 * s * s * (3 - 2 * s);
        const a = ((k + 1) * PER - 1 - i) * 4, b = ((k + 1) * PER + i) * 4;
        d[a] = d[a]! + dx * f; d[a + 1] = d[a + 1]! + dy * f; d[b] = d[b]! - dx * f; d[b + 1] = d[b + 1]! - dy * f;
      }
    }
    this.tex.needsUpdate = true;
    // hoops: the angle flown, unwound and folded into a sector; the distance from the hole becomes a gentle sway of the orbit, and the copies braid it into a ring
    const N = Math.max(this.plan, 1), fold = this.foldOf(N), A = new Float32Array(PER);
    for (let k = 0; k < n; k++) {
      let th = 0, lo = 1e9, hi = -1e9;
      for (let i = 0; i < PER; i++) {
        const o = (k * PER + i) * 4, x = d[o]!, y = d[o + 1]!; if (i) { const u = d[o - 4]!, v = d[o - 3]!; th += (u * y - v * x) / (x * x + y * y + 0.7); }
        A[i] = th; lo = Math.min(lo, th); hi = Math.max(hi, th);
      }
      const R0 = new Float32Array(PER); for (let i = 0; i < PER; i++) R0[i] = Math.hypot(d[(k * PER + i) * 4]!, d[(k * PER + i) * 4 + 1]!);
      soften(A, 60); soften(R0, 60); soften(R0, 60);
      const sx = new Float32Array(PER), sy = new Float32Array(PER); for (let i = 0; i < PER; i++) { sx[i] = d[(k * PER + i) * 4]!; sy[i] = d[(k * PER + i) * 4 + 1]!; } soften(sx, 32); soften(sy, 32);
      for (let i = 0; i < PER; i++) { this.petal[(k * PER + i) * 4 + 2] = sx[i]!; this.petal[(k * PER + i) * 4 + 3] = sy[i]!; }
      const half = Math.max((hi - lo) / 2, 0.6), mid = (hi + lo) / 2, reach = (Math.PI / fold) * (1.5 + 1.3 * ((k * 0.618) % 1));
      const kk = (k + 0.5) / N, hoop = 2.9 + 2.75 * Math.pow(kk, 0.8), sway = 0.34 + 0.05 * hoop;
      for (let i = 0; i < PER; i++) {
        const o = (k * PER + i) * 4, r = R0[i]!, q = Math.sqrt(r * r + 0.3) - 0.547, h = 1 - Math.exp(-q / 3.1);
        this.petal[o] = (0.72 * (2 * i / PER - 1) + 0.28 * ((A[i]! - mid) / half)) * reach; this.petal[o + 1] = hoop + sway * (h * 2.2 - 1.1);
      }
    }
    // the calm paths of neighbouring lives meet where the lives meet (petals do not: there every life fades at its ends)
    for (let k = 0; k + 1 < n; k++) for (let c = 2; c < 4; c++) {
      const e = ((k + 1) * PER - 1) * 4 + c, b = (k + 1) * PER * 4 + c, dv = this.petal[b]! - this.petal[e]!;
      for (let i = 0; i < 90; i++) { const s = 1 - i / 90, f = 0.5 * s * s * (3 - 2 * s); this.petal[e - i * 4] = this.petal[e - i * 4]! + dv * f; this.petal[b + i * 4] = this.petal[b + i * 4]! - dv * f; }
    }
    this.petalTex.needsUpdate = true;
  }
  private foldOf(n: number): number { return n <= 10 ? 9 : n <= 18 ? 8 : 7; }
  /** rosette: n-fold copies, otherwise three strands. */
  setMode(rosette: boolean, dt: number): void {
    const n = this.count; this.fold = this.foldOf(this.plan); this.fresh = Math.min(1, this.fresh + dt / 1.8); this.u.uNew.value.y = this.fresh * this.fresh * (3 - 2 * this.fresh);
    this.u.uRos.value = rosette ? 1 : 0; this.u.uFold.value = this.fold;
    this.geo.instanceCount = rosette ? n * this.fold * 2 : n * 3; this.silkGeo.instanceCount = n;
  }
}
