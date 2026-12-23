import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE } from './batch';

export const enum G { bead, loose, end, spark, strain, life, dull, mark, will }
/** Every small light: jewels on the line, those that have come off, the far end, whatever is on its way. */
export class Glints {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  constructor(frame: Frame, order: number, cap = 400) {
    const g = quadGeo(cap); this.b = new Batch(g, ['iA', 'iB', 'iC'], cap, (d, o) => d[0]![o + 2]! * 9);
    this.mesh = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;                   // A: x y r type   B: colour, strength   C: flare, x, y, seed
void main(){ float e = iA.w < .5 ? 4.+9.*iC.x : iA.w < 1.5 ? 6. : iA.w < 2.5 ? 7.  : iA.w > 7.5 ? 9. : iA.w > 6.5 ? 5. : iA.w > 5.5 ? 3. : 8.; p = aV*e; vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy + p*iA.z, 0., 1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC; const vec3 HOT = vec3(1.,.96,.90);
void main(){
  float r = length(p), px = max(fwidth(p.x),1e-4), A = 0.; vec3 c = vB.rgb, C;
  if (vA.w < .5) {                                      // a jewel: deep inside, a bright edge, one point of light
    float fl = vC.x, win = smoothstep(4.+9.*fl, 1.5, r); float in_ = smoothstep(1.+px, 1.-px, r); float z = sqrt(max(1.-r*r,0.)); vec2 q = p - vec2(-.32,.36);
    C = c*in_*(.30 + 1.5*pow(1.-z,1.6) + .55*pow(z,3.)) + HOT*exp(-dot(q,q)*13.)*2.6 + mix(c,HOT,.35)*ln(r-.98, max(px*.9,.10))*1.15 + mix(c,HOT,.5)*exp(-dot(p+vec2(-.25,.32),p+vec2(-.25,.32))*3.)*.35*in_;
    C += c*(exp(-max(r-1.,0.)*1.5)*.20 + fl*exp(-r*.55)*1.3)*win*(1.-in_*.6) + HOT*fl*(exp(-abs(p.x)/(px*.8+.10))*exp(-abs(p.y)*.42) + exp(-abs(p.y)/(px*.8+.10))*exp(-abs(p.x)*.42))*1.6*win; A = in_*.92;
  } else if (vA.w < 1.5) {                              // a piece of you, adrift: catch it; the ring is the time it still knows you. C: life, how many, guttering
    float life = vC.x, n = vC.y, gut = vC.z, win = smoothstep(6.,2.6,r), w = px*.8+.06; vec3 warm = mix(c, vec3(1.,.72,.36), .34), pale = mix(warm, vec3(.55,.62,.72), .55*(1.-smoothstep(0.,.30,life)));
    C = HOT*exp(-r*r*2.6)*3.4*gut + warm*(exp(-r*r*.75)*1.7 + exp(-r*.85)*.30)*gut*win; float m = min(n-1.,6.);
    for (int i = 0; i < 6; i++){ if (float(i) >= m) break; float b = uTime*(1.4+.1*float(i)) + float(i)*TAU/m + vC.w*9.; vec2 q = p - 1.55*vec2(cos(b),sin(b)); C += mix(c,HOT,.5)*exp(-dot(q,q)*22.)*2.0*gut; }
    float a = fract(atan(p.x,p.y)/TAU+1.), on = smoothstep(life+.004, life-.004, a), Q = 2.75; C += mix(pale,HOT,.35)*ln(r-Q, max(px*.9,.055))*(.10+1.25*on) + pale*ln(r-Q,.30)*.14*on; A = .55*exp(-r*r*.6);
  } else if (vA.w < 2.5) {                              // the far end of your line: a small clear star in a ring that closes when it may be called
    float win = smoothstep(7.,3.,r), a = atan(p.x,p.y)/TAU+.5; float on = smoothstep(vC.y+.004, vC.y-.004, a); C = HOT*(exp(-r*r*2.2)*3.8) + c*exp(-r*.85)*.42*win;
    C += mix(c,HOT,.3)*ln(r-2.7, max(px*.85,.11))*(.16 + (1.1+1.2*vC.x)*on); C += c*ln(r-2.7,.55)*(.05+.22*vC.x)*on; A = .5*exp(-r*r*.5);
  } else if (vA.w < 3.5) {                              // a spark on its way
    vec2 d = vC.yz; float l = length(d); vec2 t = l > .001 ? d/l : vec2(1.,0.); vec2 q = vec2(dot(p,t), dot(p,vec2(-t.y,t.x))); float e = dot(p,p), u = clamp(-q.x/max(l,.01),0.,1.), w = 1.-u; float tail = exp(-sq(q.y/(.62*w+.02)))*w*w*step(q.x,0.); C = (HOT*exp(-e*3.)*3.5 + c*exp(-e*.8)*.9 + c*exp(-sqrt(e))*.18 + mix(c,HOT,w*w*.5)*tail*1.9)*smoothstep(8.,6.5,r);
  } else if (vA.w > 7.5) {                              // here is your will: the place where all of you want to be. C: ready, burst
    float win = smoothstep(9.,4.,r), a = atan(p.x,p.y)/TAU+.5, on = smoothstep(vC.x+.004, vC.x-.004, a), br = .85+.15*sin(uTime*1.7), Q = 3.1*(1.+1.3*vC.y); C = HOT*exp(-r*r*3.2)*2.2 + c*(exp(-r*r*.30)*.42 + exp(-r*.55)*.16)*br*win + mix(c,HOT,.35)*ln(r-Q, max(px*.9,.085))*(.14+.95*on)*(1.-.7*vC.y) + c*ln(r-Q,.5)*.16*on;
    for (int i = 0; i < 4; i++){ float b = float(i)*TAU/4.+PI/4.; vec2 q = mat2(cos(b),-sin(b),sin(b),cos(b))*p; C += c*exp(-sq(q.y/max(px*.8,.07)))*smoothstep(4.0,4.25,q.x*(1.-.3*vC.y))*smoothstep(5.4,4.6,q.x)*(.35+.5*vC.x); } A = .35*exp(-r*r*.2);
  } else if (vA.w > 6.5) {                              // of all of you, this one follows the hand
    float a = atan(p.y,p.x)/TAU, tr = fract(a*3.-uTime*.09); C = c*(ln(r-3.5, max(px*.9,.045))*smoothstep(.0,.08,tr)*smoothstep(.72,.60,tr)*1.5 + ln(r-3.5,.35)*.10 + exp(-r*r*.16)*.12)*smoothstep(5.,4.,r);
  } else if (vA.w > 5.5) {                              // a bead of somebody else: a dull pearl, no light of its own
    float in_ = smoothstep(1.+px, 1.-px, r); vec2 q = p - vec2(-.35,.4); C = c*(in_*(.10+.30*exp(-dot(q,q)*1.4)) + ln(r-.93, max(px*.9,.13))*1.05) + vec3(.9,.95,1.)*exp(-dot(q,q)*12.)*.8; A = in_*.95;
  } else if (vA.w > 4.5) {                              // one of your lights: a small four-pointed star, or the empty ring it leaves. C: flare, lit
    float win = smoothstep(8.,4.,r); if (vC.y < .5) { C = c*ln(r-1.05, max(px*.8,.17))*.62; A = .5*exp(-r*r*.35); }
    else { float f = vC.x, w = px*.7+.10, cr = exp(-abs(p.x)/w)*exp(-abs(p.y)*(.95-.45*min(f,1.))) + exp(-abs(p.y)/w)*exp(-abs(p.x)*(.95-.45*min(f,1.))); C = (HOT*exp(-r*r*1.7)*4.6 + c*(exp(-r*r*.55)*1.3 + exp(-r*.95)*.30) + mix(c,HOT,.5)*cr*1.0 + c*f*(exp(-r*.55)*2.2 + exp(-r*r*.3)*3.))*win; A = .75*exp(-r*r*.30); }
  } else {                                              // somebody presses here
    float e = vC.x; C = mix(vec3(1.,.66,.28), vec3(1.,.14,.06), smoothstep(.3,1.,e))*(exp(-r*r*.9)*.8 + exp(-r*.9)*.35)*e*(1.+.35*sin(uTime*36.)*e)*smoothstep(8.,3.,r);
  }
  o = vec4(C*vB.a, A*min(vB.a,1.));
}`), order);
  }
}
