import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE, type RGB } from './batch';
import { Copies, TILE, copyMat, nearX, nearY } from './tile';

export const HOLD = 0.06; // seconds of black before a great birth
export const enum B { star, fail, catch_, hurt, flash, cut, pick, burn, forget, thorn, warn, slice, turn }
/** Everything that is over in a second or two. */
export class Bursts {
  readonly group = new THREE.Group(); private b: Batch; private m: THREE.Mesh; private em: THREE.Mesh;
  private list: { type: B; x: number; y: number; age: number; life: number; c: RGB; s: number; seed: number; ext: number; hold: number; turn: number }[] = [];
  private eu = { uE: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 99, 0)) }, uEC: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uEV: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) } }; private ei = 0; private cp = new Copies(); private gEm = quadGeo(1500);
  constructor(frame: Frame, order: number) {
    const g = quadGeo(32); this.b = new Batch(g, ['iA', 'iB', 'iC'], 32, (d, o) => d[2]![o + 1]!);
    this.m = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;
void main(){ p = aV*iC.y; vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC;                    // A: x y age type  B: hue, strength  C: seed, extent
const vec3 HOT = vec3(1.,.95,.87);
float lnr(float r){ return log(r+.05); }
void main(){
  float r = length(p), E = vC.y; if (r > E) discard; float t = vA.z, S = vB.w, px = max(fwidth(p.x),1e-5), a = atan(p.y,p.x), win = smoothstep(E, E*.55, r); vec3 hue = vB.rgb, C = vec3(0.); float A = 0.;
  if (vA.w < .5) {                                      // a star is born
    float u = (t - vC.z)*mix(1.9,1.,smoothstep(.45,1.1,S)), Q = min(S, 1.9);
    if (u < 0.) { C = HOT*exp(-r*r/.0016)*9.*min(S,1.); o = vec4(C, 0.); return; }
    float w = .085*S*(1.+1.1*u);
    C += HOT*(15.*Q*exp(-u*8.5) + 1.8*exp(-u*mix(5.5,3.,smoothstep(.6,1.6,S))))/(1.+pow(r/w, 2.6))*win;
    C += mix(hue,HOT,.30)*Q*exp(-u*7.5)*exp(-r/(.45*S))*win*(S > 2.5 ? .55 : 1.);
    // fine rays, no two alike
    for (int j = 0; j < 2; j++){ float N = j == 0 ? 74. : 31.; float ar = (a/TAU+.5)*N, id = mod(floor(ar),N); vec4 h = h41(id*3.7 + vC.x + float(j)*50.); float da = (fract(ar)-.25-.5*h.x)/N*TAU;
      float L = S*(j == 0 ? 1.2 : 2.9)*(.35+h.y*h.y*1.2)*(1.-exp(-u*(11.+6.*h.z))); float on = step(h.w, j == 0 ? .8 : .40+.18*S); float wd = max(px*.8, .008*(j == 0 ? .8 : 1.5));
      C += mix(HOT, hue*1.3, smoothstep(.1,1.,r/L))*ln(da*r, wd*(1.05-min(r/L,1.)))*smoothstep(L, L*.15, r)*smoothstep(0.,.12*S,r)*on*(j == 0 ? 2.2 : 3.4)*exp(-u*(3.0+2.*h.z)); }
    // the wave: a hair of light, with a wake which thins out
    float R = S*2.9*(1.-exp(-u*2.5)); float x = r-R; float rag = .6+.8*vnoise(vec2(a*2.5+vC.x, u*2.));
    vec3 wv = vec3(ln(x-.012*S, .014+.05*u), ln(x, .012+.045*u), ln(x+.014*S, .014+.05*u)); C += mix(hue, HOT, .45)*wv*2.4*exp(-u*mix(6.5,4.,smoothstep(.8,2.,S)))*rag*rag*win;
    C += hue*exp(-max(-x,0.)*3.4/S)*step(x,0.)*(S > 2.5 ? .05 : .13)*exp(-u*4.2)*win*rag;
    if (S > 1.45) { float R2 = S*2.1*(1.-exp(-max(u-.13,0.)*2.1)); C += mix(hue,HOT,.2)*ln(r-R2, .010+.03*u)*.55*exp(-u*4.2)*step(.13,u)*rag*rag; }
    if (S > 1.9) { float R3 = S*4.2*(1.-exp(-max(u-.05,0.)*1.7)); C += mix(hue,HOT,.6)*ln(r-R3, .012+.035*u)*1.3*exp(-u*3.8)*win*rag*rag; }
    // what it was made of drifts off as a small nebula
    float g = S*.95*(1.-exp(-u*3.2)); vec2 q = p/max(g,.05); float qr = length(q); if (qr < 1.7){ vec2 sw = q*1.6 + vC.x; float f = fbm(sw + .9*vec2(fbm(sw*1.3+3.,3), fbm(sw*1.3+8.,3)) - q*u*.25, 5); float fil = pow(1.-abs(2.*f-1.), 6.);
      float sh = smoothstep(1.55,.55,qr+ (f-.5)*1.1)*smoothstep(.05,.7,qr); C += mix(hue, hue.gbr*.7+hue*.3, .45*f)*(fil*1.1+f*f*.35)*sh*1.25*exp(-u*2.4)*smoothstep(0.,.10,u); }
  } else if (vA.w < 1.5) {                              // nothing came of it: soot
    float g = .25+.75*(1.-exp(-t*3.)); float f = fbm(p*2.6+vC.x+t*.4, 4); float sh = smoothstep(g, g*.3, r+(f-.5)*.6);
    float x = r-g; C = vec3(.34,.37,.42)*(sh*f*f*.65 + ln(x,.02+.05*t)*.7*smoothstep(.45,.62,vnoise(vec2(a*4.+vC.x, t*3.))))*exp(-t*2.6); C += vec3(.7,.7,.72)*exp(-r*r/.012)*exp(-t*14.)*1.4*(.5+.5*sin(t*90.)); A = sh*.5*exp(-t*2.2);
  } else if (vA.w < 2.5) {                              // one more has fallen in
    C = mix(hue,HOT,.55)*(5.*exp(-t*13.)/(1.+pow(r/(.05+.05*S),2.4)) )*win + hue*ln(r-(.12+1.1*S*(1.-exp(-t*7.))), .012+.05*t)*1.7*exp(-t*7.);
    C += HOT*exp(-abs(p.y)/(px+.006))*exp(-abs(p.x)*5./S)*2.2*exp(-t*15.);
  } else if (vA.w < 3.5) {                              // you were touched: short
    t *= 1.7;
    float R = 3.4*(1.-exp(-t*3.6)), x = r-R, rag = .25+1.3*pow(vnoise(vec2(a*5.+vC.x, t*3.)),2.); C = vec3(1.,.34,.16)*(ln(x,.016+.03*t)*2.6 + ln(x+.10+.2*t,.010+.02*t)*.9)*rag*exp(-t*4.2)*win + vec3(1.,.6,.4)*exp(-r*r/.12)*6.*exp(-t*12.); C += vec3(1.,.3,.14)*exp(-max(-x,0.)*7.)*step(x,0.)*.07*exp(-t*5.)*win; A = .5*exp(-t*5.)*win;
  } else if (vA.w < 4.5) {                              // dark turns to light
    float R = .30+1.0*S*(1.-exp(-t*9.)); C = HOT*7.*exp(-t*16.)/(1.+pow(r/.13,2.6))*win + mix(hue,HOT,.5)*ln(r-R,.012+.05*t)*1.5*exp(-t*7.5) + hue*exp(-r*2.2)*.9*exp(-t*6.)*win;
  } else if (vA.w < 5.5) {                              // the line is cut: a slash across it, red and gold
    vec2 d = vec2(cos(vC.w),sin(vC.w)), q = vec2(dot(p,d), dot(p,vec2(-d.y,d.x))); float L = .25+1.5*(1.-exp(-t*14.)), w = max(px,.020*(1.-min(t*2.2,.9))); C = vec3(1.,.72,.40)*exp(-sq(q.y/w))*smoothstep(L,L*.1,abs(q.x))*9.*exp(-t*13.) + vec3(1.,.30,.10)*exp(-abs(q.y)*14.)*smoothstep(L,0.,abs(q.x))*1.2*exp(-t*10.);
    C += HOT*8.*exp(-t*17.)/(1.+pow(r/.10,2.4))*win + vec3(1.,.42,.16)*ln(r-(.1+1.1*(1.-exp(-t*6.))),.012+.05*t)*1.1*exp(-t*9.)*win;
  } else if (vA.w < 6.5) {                                              // one comes back
    C = mix(hue,HOT,.4)*(2.4*exp(-t*12.)/(1.+pow(r/.07,2.4)) + ln(r-(.10+.34*(1.-exp(-t*8.))),.010+.03*t)*1.1*exp(-t*8.))*win + HOT*(exp(-abs(p.x)/(px+.005))*exp(-abs(p.y)*9.)+exp(-abs(p.y)/(px+.005))*exp(-abs(p.x)*9.))*1.6*exp(-t*9.);
  } else if (vA.w < 7.5) {                              // burnt in passing: a hit, there and gone
    float R = .20+.72*S*(1.-exp(-t*15.)); C = HOT*9.*exp(-t*21.)/(1.+pow(r/(.07+.08*S),2.6))*win + hue*ln(r-R, max(px,.014+.05*t))*2.6*exp(-t*14.)*(.6+.8*vnoise(vec2(a*3.+vC.x,t*4.))) + hue*exp(-r/(.30*S))*2.2*exp(-t*14.)*win;
    float N = 9., ar = (a/TAU+.5)*N + vC.x, id = mod(floor(ar),N), da = (fract(ar)-.5)/N*TAU; float h = h11(id*7.3+vC.x), L = S*(.7+1.3*h)*(1.-exp(-t*16.)); C += mix(HOT,hue,.45)*ln(da*r, max(px*.8,.013)*(1.05-min(r/L,1.)))*smoothstep(L,L*.2,r)*smoothstep(R*.35,R*.6,r)*3.*exp(-t*11.);
  } else if (vA.w < 8.5) {                              // it forgets you: the colour runs in, what stays is dark
    float k = clamp(t/.42,0.,1.), R = mix(.72,.26,k*k*(3.-2.*k)), x = r-R; float sp = wn((a/TAU+.5)*12.+lnr(r)*2.2+t*2., t*3., 12.); vec3 dead = vec3(.46,.62,.85); vec3 c = mix(hue, dead, smoothstep(.3,1.,k));
    C = c*(ln(x,max(px,.013+.010*(1.-k)))*(.35+1.5*k) + exp(-max(x,0.)*7.)*step(0.,x)*.35*pow(sp,2.)*(1.-k))*smoothstep(.62,.40,t) + hue*exp(-r*r/(.03*(1.-k)+.004))*2.2*(1.-k); A = smoothstep(R,R*.75,r)*k*.9*smoothstep(.62,.45,t);
  } else if (vA.w < 9.5) {                              // a thorn: short needles from the line
    float N = 7., ar = (a/TAU+.5)*N + vC.x, id = mod(floor(ar),N), da = (fract(ar)-.5)/N*TAU, h = h11(id*5.1+vC.x), L = (.22+.42*h)*(1.-exp(-t*30.)); C = mix(HOT,hue,.35)*ln(da*r, max(px*.9,.016)*(1.05-min(r/L,1.)))*smoothstep(L,L*.3,r)*4.5*exp(-t*12.) + HOT*5.*exp(-t*18.)/(1.+pow(r/.05,2.4))*win + hue*ln(r-(.08+.30*(1.-exp(-t*11.))),.010+.03*t)*1.3*exp(-t*10.);
  }
  else if (vA.w < 10.5) {                               // somebody closes round you: a ring of ice draws in
    float k = clamp(t/.55,0.,1.), R = mix(2.1,.52,1.-pow(1.-k,2.2)); float ds = smoothstep(.28,.40,abs(fract((a/TAU+.5)*18.+t*1.2)-.5)*2.); C = mix(hue,HOT,.25)*(ln(r-R,max(px,.014))*2.1*ds + exp(-abs(r-R)*9.)*.22)*smoothstep(0.,.12,k)*smoothstep(1.,.72,k);
  } else if (vA.w > 11.5) {                             // time turns round: a dial of fine strokes, run backwards (hold: 1 it begins, 0 it ends)
    float k = clamp(t/.7,0.,1.), in_ = vC.z > .5 ? 1.-k : k, R = mix(.5,3.6,in_*in_*(3.-2.*in_)), N = 60., ar = (a/TAU+.5)*N + (vC.z > .5 ? 1. : -1.)*k*k*9., id = floor(ar), f = abs(fract(ar)-.5)/N*TAU*r; float big = step(4.5, mod(id+.5,5.)+.5); C = mix(hue,HOT,.4)*exp(-sq(f/max(px*.9,.010)))*smoothstep(R-.10-.16*big,R-.06-.16*big,r)*smoothstep(R+.02,R-.02,r)*2.2*sin(PI*min(k+.05,1.)) + hue*exp(-abs(r-R)*5.)*.16*(1.-k);
  } else {                                              // its line is cut: a clean bright slash
    vec2 d = vec2(cos(vC.w),sin(vC.w)), q = vec2(dot(p,d), dot(p,vec2(-d.y,d.x))); float L = .3+1.9*(1.-exp(-t*18.)), w = max(px,.026*(1.-min(t*2.4,.92))); C = vec3(.92,.97,1.)*exp(-sq(q.y/w))*smoothstep(L,L*.05,abs(q.x))*12.*exp(-t*11.) + hue*exp(-abs(q.y)*11.)*smoothstep(L,0.,abs(q.x))*1.6*exp(-t*9.) + vec3(1.)*9.*exp(-t*19.)/(1.+pow(r/.09,2.4))*win + hue*ln(r-(.1+1.2*(1.-exp(-t*7.))),.010+.04*t)*1.3*exp(-t*9.)*win;
  }
  o = vec4(max(C,0.), A);
}`), order);
    this.em = mesh(this.gEm, copyMat(frame, this.eu, this.cp, NOISE + /* glsl */ `
in vec2 aV; out vec2 q; out vec3 vC; uniform vec4 uE[10], uEC[10], uEV[10];
vec2 at(vec2 c, vec4 h, float t, vec4 V, float a){ float sp = V.x*(.12+1.1*h.y*h.y+.25*h.w), k = 2.1+1.6*h.z; vec2 d = vec2(cos(a),sin(a)); float s = sp*(1.-exp(-k*t))/k*2.4; float cu = (h.w-.5)*1.6*t; float cc = cos(cu), ss = sin(cu); return c + mat2(cc,ss,-ss,cc)*d*s + vec2(0.,-V.z*t*t); }
void main(){
  int sl = gl_InstanceID/150, i = gl_InstanceID - sl*150; vec4 e = uE[sl], c = uEC[sl], V = uEV[sl]; vec4 h = h41(float(gl_InstanceID)*1.37+e.w*7.), g = h41(float(gl_InstanceID)*2.71+e.w*3.+40.);
  float life = V.y*(.35+.65*g.x), t = e.z; q = aV*2.; vC = vec3(0.); gl_Position = vec4(2.,2.,2.,1.);
  if (t < 0. || t > life || float(i) >= c.a) return;
  float a = g.y*TAU; vec2 p = at(e.xy,h,t,V,a), b = at(e.xy,h,max(t-.025,0.),V,a); vec2 d = p-b; float l = length(d); d = l > 1e-5 ? d/l : vec2(1.,0.);
  float x = t/life, w = (.75+1.1*g.z*g.z)*uUnit*(1.-.5*x); float px = .62*uUnit/uPx, dim = min(w/px,1.); w = max(w,px);
  vec2 o_ = d*aV.x*(w*2.+l*.6) + vec2(-d.y,d.x)*aV.y*w*2.;
  float tw = .65+.35*sin(t*40.*g.w+g.y*30.); vC = mix(vec3(1.,.93,.82), c.rgb, smoothstep(0.,.35,x)*V.w)*(1.-x)*(1.-x)*tw*dim*(2.2+2.*g.z)*w/(w+l*.25);
  gl_Position = uVP*vec4(p+o_,0.,1.); gl_Position.z = 0.;
}`, /* glsl */ `in vec2 q; in vec3 vC; void main(){ o = vec4(vC*exp(-dot(q,q)*1.2), 0.); }`), order + 1);
    this.group.add(this.m, this.em);
  }
  add(type: B, x: number, y: number, c: RGB, s: number, life: number, ext: number, hold = 0, turn = 0): void { if (this.list.length >= 32) this.list.shift(); this.list.push({ type, x, y, age: 0, life, c, s, seed: Math.random() * 90, ext, hold, turn }); }
  clear(): void { this.list.length = 0; for (const e of this.eu.uE.value) e.z = 99; }
  /** n sparks (≤150) flung with this speed; `gold` 0 keeps them white hot */
  embers(x: number, y: number, c: RGB, n: number, speed: number, life: number, delay = 0, fall = 0, tint = 1): void {
    const i = this.ei; this.ei = (i + 1) % 10; this.eu.uE.value[i]!.set(nearX(x), nearY(y), -delay, Math.random() * 60); this.eu.uEC.value[i]!.set(c[0], c[1], c[2], n); this.eu.uEV.value[i]!.set(speed, life, fall, tint);
  }
  update(dt: number): void {
    for (const e of this.eu.uE.value) { e.z += dt; if (dt < 0 && e.z < 0) e.z = 99; } this.em.visible = this.eu.uE.value.some((e, i) => e.z < this.eu.uEV.value[i]!.y); this.gEm.instanceCount = 1500 * this.cp.cover(-TILE.x / 2, -TILE.y / 2, TILE.x / 2, TILE.y / 2, 1.5);
    this.b.begin(); this.list = this.list.filter((l) => l.age < l.life && l.age >= 0);
    for (const l of this.list) { this.b.set(0, l.x, l.y, l.age, l.type).set(1, l.c[0], l.c[1], l.c[2], l.s).set(2, l.seed, l.ext, l.hold, l.turn).next(); l.age += dt; }
    this.b.end(this.m);
  }
}
