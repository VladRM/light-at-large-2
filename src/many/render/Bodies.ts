import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE } from './batch';

/** The dark ones: small eclipses, lit from the side where you are. */
export class Bodies {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  readonly u = { uSharp: { value: 0 } };
  constructor(frame: Frame, order: number) {
    const g = quadGeo(128); this.b = new Batch(g, ['iA', 'iB', 'iC', 'iD', 'iE'], 128);
    this.mesh = mesh(g, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC, iD, iE; out vec2 p; flat out vec4 vA, vB, vC, vD, vE;
void main(){ p = aV*5.; vA = iA; vB = iB; vC = iC; vD = iD; vE = iE; gl_Position = uVP*vec4(iA.xy + p*iA.z, 0., 1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC, vD, vE; uniform float uSharp;
float vesica(vec2 q, float r, float d){ q = abs(q); float b = sqrt(r*r-d*d); return (q.y-b)*d > q.x*b ? length(q-vec2(0.,b)) : length(q-vec2(-d,0.))-r; }
void main(){
  float r = length(p); if (r > 4.95) discard; float px = max(fwidth(p.x), 1e-4), kind = vA.w, held = vB.w, born = vC.a, stun = vD.x, near = vD.y, show = vD.w;
  vec2 v = vB.xy, q = vec2(dot(p,vec2(-v.y,v.x)), dot(p,v));
  float edge = smoothstep(4.95, 2.6, r); vec2 e = p/max(r,1e-3); float a = atan(p.y,p.x);
  vec3 C = vec3(0.); float A = 0.;
  if (kind > 2.5) {                                   // a sleeper: a pearl of mist, no edge, no hurry
    float br = .5+.5*sin(uTime*1.1 + vE.w*30.); float m = vnoise(p*1.1 + vE.w*20. + uTime*.12);
    vec3 c = mix(vec3(.74,.66,.92), vC.rgb, .12 + .6*held);
    C = c*(exp(-r*r*.95)*(.20+.06*br)*(.6+.8*m) + ln(r-1.05,.22)*.13 + exp(-r*.9)*.05)*edge*(1.+.8*held); A = .55*exp(-r*r*.7);
  } else {
    float d = kind > 1.5 ? vesica(vec2(q.x*1.08, q.y > 0. ? q.y*.74 : q.y*1.75), 4.03, 3.31) : length(vec2(q.x*(1.+.10*vB.z), q.y/(1.+.14*vB.z))) - 1.;
    d += (1.-born)*(1.-born)*.8;
    float lit = .5+.5*dot(e, vE.xy); lit = .07 + 1.5*lit*lit*lit*lit;
    float w = max(px*mix(1.05,.85,uSharp), .022*(1.+.8*held+1.6*lit)); float out_ = max(d, 0.), cover = smoothstep(px,-px,d);
    vec3 ink = mix(mix(vec3(.46,.71,1.), vec3(.42,.46,.52), stun), vC.rgb*1.35, held);
    float rim = ln(d, w)*(1.35+.9*near+.8*uSharp)*lit*(1.-.55*stun);
    if (kind > .5 && kind < 1.5) rim += ln(d-.20, w*.8)*.75*lit;
    if (stun > .01) rim *= .45+.55*smoothstep(.35,.65,vnoise(vec2(a*3., uTime*9.)));
    float str = wn((a+PI)/TAU*26., vE.w*40.+uTime*.25, 26.); float cor = exp(-out_*(2.1-.5*near))*(.045+.12*str*str+.08*near)*(.30+.80*lit)*(1.+.5*held);
    C = ink*(rim + cor*(1.-cover))*edge; A = max(cover, .72*exp(-out_*1.5)*edge);
    C += ink*ln(d+.10, .09)*cover*.10*lit;           // the light creeps a little round the edge
    if (vD.z > 0.) C += vec3(1.,.36,.10)*ln(d, w*1.6)*vD.z*1.8;
  }
  float k = smoothstep(0.,.6,born)*show; o = vec4(C*k, clamp(A,0.,1.)*k);
}`), order);
  }
}

/** You: the only warm light there is. Up to three at once, while one goes out and the next goes on. */
export class You {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  readonly u = { uPetals: { value: 3 }, uBlink: { value: 0 }, uTense: { value: 0 } };
  constructor(frame: Frame, order: number) {
    const g = quadGeo(6); this.b = new Batch(g, ['iA', 'iB', 'iC'], 6);
    this.mesh = mesh(g, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;
void main(){ p = aV*2.6; vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy + p, 0., 1.); gl_Position.z = 0.; }`, /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC; uniform float uPetals, uBlink, uTense;
float ln(float d, float w){ float x = d/w; return exp(-x*x); }
void main(){
  float r = length(p); if (r > 2.58) discard; float R = vA.z, px = max(fwidth(p.x),1e-5), L = vA.w; vec2 v = vB.xy, q = vec2(dot(p,vec2(-v.y,v.x)), dot(p,v));
  float slim = vC.a > 1.5 && vC.a < 2.5 ? 1. : 0.; vec2 s = vec2(q.x*(1.+.35*slim+.12*vB.z), q.y/(1.+.9*slim+.25*vB.z)); float d = length(s)/R;
  float blink = mix(1., .42+.58*(.5+.5*sin(uTime*13.)), uBlink), win = smoothstep(2.55,.4,r);
  vec3 warm = vec3(1.,.90,.74), C = vec3(1.,.96,.90)*5.2*smoothstep(1.,.25,d) + warm*2.2*exp(-d*d*1.1);
  C += warm*(.13*exp(-d*.75) + .05*exp(-r*2.4))*win + mix(warm,vC.rgb,.7)*.05*exp(-r*1.7)*win;
  float cr = exp(-abs(p.x)/(px*1.1+.006))*exp(-abs(p.y)*2.6) + exp(-abs(p.y)/(px*1.1+.006))*exp(-abs(p.x)*2.6); C += warm*cr*.30*win;
  if (vC.a > .5 && vC.a < 1.5) C += warm*ln(r-R*1.42, max(px,.010))*.5;
  C *= blink;
  // petals: what you can still lose
  float A = 0.; float Q = max(R*2.05,.50);
  for (int i = 0; i < 3; i++){
    float on = clamp(uPetals-float(i),0.,1.); if (on <= 0.) continue; float a = uTime*1.25 + float(i)*TAU/3.; vec2 c = vec2(cos(a),sin(a)), h = p - c*Q*(1.+.7*(1.-on)); vec2 t = vec2(dot(h,vec2(-c.y,c.x)), dot(h,c));
    t.y += t.x*t.x*1.1; float w = .062*(1.-smoothstep(-.17,.17,t.x)*.6); float f = smoothstep(1.,.1, length(vec2(t.x/.19, t.y/w)));
    C += vec3(1.,.82,.52)*(f*3.4 + exp(-dot(h,h)*90.)*.22)*on;
  }
  o = vec4(C*L, .6*L*exp(-d*d*.35));
}`), order);
  }
}
