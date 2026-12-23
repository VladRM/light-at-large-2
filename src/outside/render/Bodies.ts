import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE } from './batch';

/** The dark ones: small eclipses, lit from the side where you are. */
export class Bodies {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  readonly u = { uSharp: { value: 0 }, uFear: { value: 0 }, uClear: { value: 0 }, /** these are you */ uMine: { value: 0 } };
  constructor(frame: Frame, order: number) {
    const g = quadGeo(160); this.b = new Batch(g, ['iA', 'iB', 'iC', 'iD', 'iE', 'iF'], 160, (d, o) => d[0]![o + 2]! * 5);
    this.mesh = mesh(g, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC, iD, iE, iF; out vec2 p; flat out vec4 vA, vB, vC, vD, vE; flat out float vSeen;
void main(){ p = aV*5.; vA = iA; vB = iB; vC = iC; vD = iD; vE = iE; vSeen = iF.x; gl_Position = uVP*vec4(iA.xy + p*iA.z, 0., 1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC, vD, vE; flat in float vSeen; uniform float uSharp, uFear, uClear, uMine;
float vesica(vec2 q, float r, float d){ q = abs(q); float b = sqrt(r*r-d*d); return (q.y-b)*d > q.x*b ? length(q-vec2(0.,b)) : length(q-vec2(-d,0.))-r; }
void main(){
  float r = length(p); if (r > 4.95) discard; float px = max(fwidth(p.x), 1e-4), kind = vA.w, held = vB.w, born = vC.a, stun = vD.x, near = vD.y, show = vD.w, sd = fract(vE.w);
  vec2 v = vB.xy, q = vec2(dot(p,vec2(-v.y,v.x)), dot(p,v));
  float edge = smoothstep(4.95, 2.6, r); vec2 e = p/max(r,1e-3); float a = atan(p.y,p.x);
  vec3 C = vec3(0.); float A = 0., rimD = r-1.;
  if (kind > 3.5) {                                   // a gift: pale gold in a slow ring
    vec3 gold = vec3(1.,.70,.30), pale = vec3(1.,.93,.78); float br = .9+.1*sin(uTime*1.7+sd*30.), ta = a + uTime*.32, cr = exp(-abs(p.x)/(px*.7+.03))*exp(-abs(p.y)*1.5) + exp(-abs(p.y)/(px*.7+.03))*exp(-abs(p.x)*1.5);
    float tick = smoothstep(.10,.03,abs(fract(ta/TAU*6.)-.5)); C = pale*exp(-r*r*7.)*4.2*br + gold*(exp(-r*r*1.1)*.55 + exp(-r*1.05)*.20)*br + pale*cr*.55;
    C += gold*ln(r-2.15, max(px*.85,.030))*(.55+.75*pow(.5+.5*cos(ta*2.),2.)+1.2*held) + pale*ln(r-2.15,.10)*tick*.9 + gold*ln(r-2.42, max(px*.7,.018))*.22 + gold*exp(-abs(r-2.15)*2.2)*(.05+.12*held); C *= edge; A = .5*exp(-r*r*.35);
  } else if (kind > 2.5) {                            // a sleeper: a pearl of mist, no edge, no hurry
    float br = .5+.5*sin(uTime*1.1 + sd*30.); float m = vnoise(p*1.1 + sd*20. + uTime*.12);
    vec3 c = mix(vec3(.74,.66,.92), vC.rgb, .12 + .6*held);
    C = c*(exp(-r*r*.95)*(.20+.06*br)*(.6+.8*m) + ln(r-1.05,.22)*.13 + exp(-r*.9)*.05)*edge*(1.+.8*held); A = .55*exp(-r*r*.7);
  } else {
    float d = kind > 1.5 ? vesica(vec2(q.x*1.08, q.y > 0. ? q.y*.74 : q.y*1.75), 4.03, 3.31) : length(vec2(q.x*(1.+.10*vB.z), q.y/(1.+.14*vB.z))) - 1.;
    d += (1.-born)*(1.-born)*.8; rimD = d; float was = step(1.5,vE.w), fresh = max(floor(vE.w)-2.,0.)*.01, fear = uFear*(.62+.38*near); d += fear*(.035*sin(a*5.+uTime*31.+sd*50.)+.10);
    float lit = .5+.5*dot(e, vE.xy); lit = .07 + 1.5*lit*lit*lit*lit; lit = mix(lit, .72+.35*lit, .85*held); lit = mix(lit, max(lit,.42), uClear); lit = mix(lit, .50+.25*lit, fear);
    float w = max(px*mix(1.05,.85,uSharp), .022*(1.+.25*held+1.6*lit)); float out_ = max(d, 0.), cover = smoothstep(px,-px,d);
    vec3 ink = mix(mix(vec3(.46,.71,1.), vec3(.42,.46,.52), stun), vC.rgb*1.35, held);
    float rim = ln(d, w)*(1.35+.9*near+.8*uSharp)*lit*(1.-.55*stun);
    if (kind > .5 && kind < 1.5) rim += ln(d-.20, w*.8)*.75*lit;
    if (stun > .01) rim *= .45+.55*smoothstep(.35,.65,vnoise(vec2(a*3., uTime*9.)));
    rim *= 1.+.35*held; vec3 heart = vec3(1.,.96,.90)*ln(d,w*.45)*held*1.1;
    float dash = smoothstep(.22,.50,abs(fract(a/TAU*9.+uTime*.35)-.5)*2.); rim *= mix(1., .18+.95*dash, fear*(1.-held)); ink = mix(ink, vec3(.86,.83,.86), fear*.85*(1.-held));
    float str = wn((a+PI)/TAU*26., sd*40.+uTime*.25, 26.); float lean = vE.z; ink = mix(ink, mix(vec3(1.,.62,.30), vec3(1.,.20,.08), lean), lean*.75*(1.-held));
    float cor = exp(-out_*(2.1-.5*near))*(.045+.12*str*str+.08*near)*(.30+.80*lit)*(1.+.5*held);
    cor *= 1.-.8*fear; C = (ink*(rim + cor*(1.-cover)) + heart)*edge; A = max(cover*(1.-.62*fear), .72*exp(-out_*1.5)*edge*(1.-.8*fear));
    C += ink*ln(d+.10, .09)*cover*.10*lit;           // the light creeps a little round the edge
    // it was you once: an ember of its colour is still in there
    if (was > .5) { float br = .78+.22*sin(uTime*2.6+sd*60.); br *= .42+1.5*fresh; C += (vC.rgb*(1.05*exp(-r*r*26.) + .12*fresh*exp(-r*r*5.)) + vec3(1.,.95,.9)*exp(-r*r*120.)*.55)*br*cover; }
    // you are all of them: a warm breath in every one; whom the light would take now burns cold
    if (uMine > .001) { float br = .72+.28*sin(uTime*1.7+sd*TAU), al = .45+.75*pow(.5+.5*dot(e,vE.xy),2.); vec3 gold = vec3(1.,.60,.22), ice = vec3(.80,.93,1.15); vec3 M = mix(gold, ice, held)*(ln(d,w*1.25)*(1.5+.9*br)*mix(al,1.6,held) + exp(-out_*1.7)*(.20+.10*br)*(1.-cover)*mix(1.,1.7,held)) + gold*(exp(-r*r*2.6)*.30 + exp(-r*r*22.)*1.5)*br*cover*(1.-held) + vec3(1.,.95,.85)*exp(-r*r*130.)*2.2*br*cover*(1.-held);
      float z = fract(uTime*1.5+sd*.2), R = mix(3.1,1.15,z*z*(3.-2.*z)); M += ice*(ln(r-R, max(px,.055))*1.5*smoothstep(0.,.25,z)*smoothstep(1.,.8,z) + ln(r-R,.30)*.25*smoothstep(0.,.3,z)*(1.-z))*held; C = mix(C, M*edge, uMine); }
    if (vD.z > 0.) C += vec3(1.,.36,.10)*ln(d, w*1.6)*vD.z*1.8*(1.-.85*fear);
  }
  // in the dark: nothing but a cold glint on its rim
  if (vSeen < .999) { float g = ln(rimD, max(px*.9,.030))*pow(.5+.5*cos(a-2.1-sd*1.2), 9.); C = C*vSeen*vSeen + vec3(.50,.72,1.)*g*.075*(1.-vSeen); A *= mix(.22,1.,vSeen); }
  float k = smoothstep(0.,.6,born)*show; C *= 1.+.25*held; o = vec4(C*k, clamp(A,0.,1.)*k);
}`), order);
  }
}

/** You: the only warm light there is. */
export class You {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  readonly u = { uBlink: { value: 0 }, uFull: { value: 0 }, uRise: { value: 0 }, /** the light is not you */ uBlade: { value: 0 } };
  constructor(frame: Frame, order: number) {
    const g = quadGeo(2); this.b = new Batch(g, ['iA', 'iB', 'iC'], 2, () => 2.6);
    this.mesh = mesh(g, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;                   // A: x y r strength   B: way, speed, 1 for the other you   C: hue
void main(){ p = aV*2.6; vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy + p, 0., 1.); gl_Position.z = 0.; }`, /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC; uniform float uBlink, uFull, uRise, uBlade;
float ln(float d, float w){ float x = d/w; return exp(-x*x); }
void main(){
  float r = length(p); if (r > 2.58) discard; float R = vA.z, px = max(fwidth(p.x),1e-5), L = vA.w, other = vB.w; vec2 v = vB.xy, q = vec2(dot(p,vec2(-v.y,v.x)), dot(p,v)); float a = atan(p.y,p.x);
  vec2 s = vec2(q.x*(1.+.14*vB.z), q.y/(1.+.30*vB.z)); float d = length(s)/R, blink = mix(1., .42+.58*(.5+.5*sin(uTime*13.)), uBlink), win = smoothstep(2.55,.4,r);
  vec3 warm = mix(vec3(1.,.90,.74), vec3(1.,.50,.62), other), hot = mix(vec3(1.,.96,.90), vec3(1.,.78,.82), other); vec3 ir = .5+.5*cos(TAU*(a/TAU*2. + uTime*.4 + r*.8 + vec3(0.,.33,.67)));
  vec3 C = hot*5.4*smoothstep(.92,.20,d) + warm*2.2*exp(-d*d*1.25);
  C += warm*(.13*exp(-d*.75) + .05*exp(-r*2.4))*win*(1.+1.3*uRise+1.6*uFull) + mix(warm,vC.rgb,.7)*.05*exp(-r*1.7)*win;
  float cr = exp(-abs(p.x)/(px*1.1+.006))*exp(-abs(p.y)*2.6) + exp(-abs(p.y)/(px*1.1+.006))*exp(-abs(p.x)*2.6); C += warm*cr*(.30+.5*uFull)*win;
  // full: a corona which is every colour
  if (uFull > .001) { float rr = R*(1.75+.10*sin(uTime*3.)); C += mix(vec3(1.,.72,.34), ir*1.5, .55)*(ln(r-rr, max(px*1.1,.013))*1.5 + exp(-abs(r-rr)*9.)*.30 + exp(-max(r-rr,0.)*2.2)*step(rr,r)*.16*(.6+.4*sin(a*9.+uTime*1.2)))*uFull*win; }
  // seen from the other side: cold, hard, too bright
  if (uBlade > .001) { vec3 ice = vec3(.62,.82,1.25); float t = uTime*.21, w2 = px*1.0+.004; vec3 K = vec3(1.,1.02,1.06)*9.*smoothstep(1.02,.55,d) + ice*2.6*exp(-d*d*.75) + ice*(.34*exp(-d*.62)+.12*exp(-r*1.5))*win;
    for (int i = 0; i < 6; i++){ float b = t+float(i)*PI/3.; vec2 u2 = vec2(cos(b),sin(b)); float along = dot(p,u2), ac = abs(dot(p,vec2(-u2.y,u2.x))), L2 = i%2 == 0 ? 2.45 : 1.25; if (along > 0.) K += vec3(.85,.95,1.1)*exp(-sq(ac/(w2+.030*max(1.-along/L2,0.)*exp(-along*1.5))))*pow(max(1.-along/L2,0.),1.6)*2.6; }
    K += ice*ln(r-R*2.0, max(px,.010))*.9; C = mix(C, K, uBlade); }
  o = vec4(C*blink*L, .6*L*exp(-d*d*.35));
}`), order);
  }
}
