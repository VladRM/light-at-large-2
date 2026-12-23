import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE, type RGB } from './batch';

export const HOLD = 0.06; // seconds of black before a birth
/** The place you left, falling in on itself. */
export class Hollows {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  constructor(frame: Frame, order: number) {
    const g = quadGeo(6); this.b = new Batch(g, ['iA', 'iB', 'iC'], 6);
    this.mesh = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;
void main(){ p = aV*iA.z*1.55; vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC;                    // A: x y r progress  B: hue, caught  C: ring radius, show, seed, age
void main(){
  float R0 = vA.z, r = length(p); if (r > R0*1.54) discard; float k = vA.w, R = vC.x, show = vC.y, px = max(fwidth(p.x),1e-5), a = atan(p.y,p.x)/TAU, t = vC.w; vec3 hue = vB.rgb;
  float lr = log(r/R0+.02), n = clamp(vB.w/8.,0.,1.);
  // gas on its way down: threads of a spiral, thin outside, white hot inside
  float tw = a + (.30+.16*k)*lr + t*.35; float s1 = wn(tw*34., lr*1.7 + t*4.2 + vC.z, 34.), s2 = wn(tw*13., lr*1.1 + t*2.7 + vC.z + 9., 13.);
  float th = pow(s1, 5.)*2.6 + pow(s2, 4.)*1.1; float in_ = smoothstep(min(R*1.7,R0*1.5), R*.45, r), deep = exp(-r/(R0*.30));
  float body = th*in_*(.10 + .95*deep)*smoothstep(0.,.25,k)*(.55+.9*n+.9*k);
  float core = exp(-r*r/(.004+.020*k*(1.+n)))*(1.2+5.*k*(1.+n)) + exp(-r/(.10+.12*k))*(.35+.9*n)*k;
  vec3 C = mix(hue, vec3(1.,.95,.88), smoothstep(.45*R0, .0, r)*.75)*body + mix(hue,vec3(1.,.95,.9),.65)*core;
  // the edge comes in, and drags its light behind it
  float x = r-R; float fl = .55+.9*pow(wn((a+t*.6)*9., t*2., 9.),2.);
  C += mix(hue,vec3(1.),.35)*ln(x, max(px,.010+.006*k))*(.40+.7*k)*fl; C += hue*exp(-abs(x)*8.)*.10*fl;
  float dark = .80*smoothstep(R*1.15, R*.35, r)*smoothstep(0.,.15,k) ;
  o = vec4(C*show, dark*show);
}`), order);
  }
}

export const enum B { star, fail, catch_, hurt, flash }
/** Everything that is over in a second or two. */
export class Bursts {
  readonly group = new THREE.Group(); private b: Batch; private m: THREE.Mesh; private em: THREE.Mesh;
  private list: { type: B; x: number; y: number; age: number; life: number; c: RGB; s: number; seed: number; ext: number }[] = [];
  private eu = { uE: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 99, 0)) }, uEC: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uEV: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) } }; private ei = 0;
  constructor(frame: Frame, order: number) {
    const g = quadGeo(32); this.b = new Batch(g, ['iA', 'iB', 'iC'], 32);
    this.m = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;
void main(){ p = aV*iC.y; vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC;                    // A: x y age type  B: hue, strength  C: seed, extent
const vec3 HOT = vec3(1.,.95,.87);
void main(){
  float r = length(p), E = vC.y; if (r > E) discard; float t = vA.z, S = vB.w, px = max(fwidth(p.x),1e-5), a = atan(p.y,p.x), win = smoothstep(E, E*.55, r); vec3 hue = vB.rgb, C = vec3(0.); float A = 0.;
  if (vA.w < .5) {                                      // a star is born
    float u = t - ${HOLD};
    if (u < 0.) { C = HOT*exp(-r*r/.0016)*9.; o = vec4(C, 0.); return; }
    float w = .085*S*(1.+2.*u);
    C += HOT*(15.*S*exp(-u*8.5) + 1.8*exp(-u*1.8))/(1.+pow(r/w, 2.6))*win;
    C += mix(hue,HOT,.35)*1.0*S*exp(-u*7.5)*exp(-r/(.45*S))*win;
    // fine rays, no two alike
    for (int j = 0; j < 2; j++){ float N = j == 0 ? 74. : 31.; float ar = (a/TAU+.5)*N, id = mod(floor(ar),N); vec4 h = h41(id*3.7 + vC.x + float(j)*50.); float da = (fract(ar)-.25-.5*h.x)/N*TAU;
      float L = S*(j == 0 ? 1.2 : 2.9)*(.35+h.y*h.y*1.2)*(1.-exp(-u*(11.+6.*h.z))); float on = step(h.w, j == 0 ? .8 : .40+.18*S); float wd = max(px*.8, .008*(j == 0 ? .8 : 1.5));
      C += mix(HOT, hue*1.3, smoothstep(.1,1.,r/L))*ln(da*r, wd*(1.05-min(r/L,1.)))*smoothstep(L, L*.15, r)*smoothstep(0.,.12*S,r)*on*(j == 0 ? 2.2 : 3.4)*exp(-u*(3.0+2.*h.z)); }
    // the wave: a hair of light, with a wake which thins out
    float R = S*2.9*(1.-exp(-u*2.5)); float x = r-R; float rag = .6+.8*vnoise(vec2(a*2.5+vC.x, u*2.));
    vec3 wv = vec3(ln(x-.012*S, .014+.05*u), ln(x, .012+.045*u), ln(x+.014*S, .014+.05*u)); C += mix(hue, HOT, .45)*wv*2.4*exp(-u*4.0)*rag*rag*win;
    C += hue*exp(-max(-x,0.)*3.4/S)*step(x,0.)*.13*exp(-u*4.2)*win*rag;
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
  } else if (vA.w < 3.5) {                              // you were touched
    float R = 3.4*(1.-exp(-t*3.6)), x = r-R, rag = .25+1.3*pow(vnoise(vec2(a*5.+vC.x, t*3.)),2.); C = vec3(1.,.34,.16)*(ln(x,.016+.03*t)*2.6 + ln(x+.10+.2*t,.010+.02*t)*.9)*rag*exp(-t*4.2)*win + vec3(1.,.6,.4)*exp(-r*r/.12)*6.*exp(-t*12.); C += vec3(1.,.3,.14)*exp(-max(-x,0.)*2.)*step(x,0.)*.16*exp(-t*5.)*win; A = .5*exp(-t*5.)*win;
  } else {                                              // dark turns to light
    float R = .30+1.0*S*(1.-exp(-t*9.)); C = HOT*7.*exp(-t*16.)/(1.+pow(r/.13,2.6))*win + mix(hue,HOT,.5)*ln(r-R,.012+.05*t)*1.5*exp(-t*7.5) + hue*exp(-r*2.2)*.9*exp(-t*6.)*win;
  }
  o = vec4(max(C,0.), A);
}`), order);
    this.em = mesh(quadGeo(1500), sceneMat(frame, this.eu, NOISE + /* glsl */ `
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
  add(type: B, x: number, y: number, c: RGB, s: number, life: number, ext: number): void { if (this.list.length >= 32) this.list.shift(); this.list.push({ type, x, y, age: 0, life, c, s, seed: Math.random() * 90, ext }); }
  /** n sparks (≤150) flung with this speed; `gold` 0 keeps them white hot */
  embers(x: number, y: number, c: RGB, n: number, speed: number, life: number, delay = 0, fall = 0, tint = 1): void {
    const i = this.ei; this.ei = (i + 1) % 10; this.eu.uE.value[i]!.set(x, y, -delay, Math.random() * 60); this.eu.uEC.value[i]!.set(c[0], c[1], c[2], n); this.eu.uEV.value[i]!.set(speed, life, fall, tint);
  }
  update(dt: number): void {
    for (const e of this.eu.uE.value) e.z += dt; this.em.visible = this.eu.uE.value.some((e, i) => e.z < this.eu.uEV.value[i]!.y);
    this.b.begin(); this.list = this.list.filter((l) => l.age < l.life);
    for (const l of this.list) { this.b.set(0, l.x, l.y, l.age, l.type).set(1, l.c[0], l.c[1], l.c[2], l.s).set(2, l.seed, l.ext, 0, 0).next(); l.age += dt; }
    this.b.end(this.m);
  }
}
