import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE } from './batch';

/** Those who are too large for you: dark worlds with a rim of light, and a sky of their own inside. */
export class Giants {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  constructor(frame: Frame, order: number) {
    const g = quadGeo(24); this.b = new Batch(g, ['iA', 'iB', 'iC', 'iD'], 24);                      // A: x y r seed   B: to you, held, near   C: hue, show   D: turn, tell, stun, one
    this.mesh = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC, iD; out vec2 p; flat out vec4 vA, vB, vC, vD;
void main(){ p = aV*(1.+1.1/iA.z); vA = iA; vB = iB; vC = iC; vD = iD; gl_Position = uVP*vec4(iA.xy+p*iA.z,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC, vD;
vec3 stars(vec2 u, float k, float s, float px){ vec2 g = u*k, c = floor(g); vec4 h = h41(dot(mod(c,256.),vec2(1.,61.7))+s*77.); vec2 f = (g-c-.2-.6*h.xy)/k; float m = pow(h.z,7.), tw = .75+.25*sin(uTime*(.5+h.w)+h.x*50.), w = px*(.8+1.4*m); return mix(vec3(.60,.74,1.),vec3(1.,.80,.58),h.w)*exp(-dot(f,f)/(w*w))*(.10+1.9*m)*tw*step(.30,h.z); }
void main(){
  float r = length(p), R = vA.z, sd = vA.w, d = (r-1.)*R, px = uUnit/uPx, held = vB.z, k = vC.w; if (d > 1.05) discard; vec2 e = p/max(r,1e-3); float l = .5+.5*dot(e,vB.xy), lit = .10+1.35*l*l*l*l, cover = smoothstep(px,-px,d), out_ = max(d,0.), a = atan(p.y,p.x);
  vec3 cold = vec3(.50,.73,1.), ink = mix(mix(cold,vC.rgb,.25), vC.rgb*1.35, held), C = vec3(0.);
  if (r < 1.) {
    float z = sqrt(max(1.-r*r,0.)), t = vD.x; vec2 q = p/(.55+.75*z); q = mat2(cos(t),-sin(t),sin(t),cos(t))*q; float pw = px/R/(.55+.75*z)*1.0;
    vec2 u = q*1.25+sd*37.; float n = fbm(u,5), m = fbm(u*1.7+n*2.4+11.,4), rd = 1.-abs(2.*m-1.); vec3 neb = mix(vC.rgb,vec3(.35,.45,1.),.35+.4*sin(sd*40.))*smoothstep(.42,.85,n)*(.16+.55*pow(rd,6.)) + vec3(1.,.72,.44)*pow(rd,14.)*smoothstep(.45,.7,n)*.16;
    float lim = smoothstep(1.,.62,r); C = (neb*.62 + stars(q,7.,sd,pw) + stars(q+3.3,13.,sd+1.,pw)*.55 + vec3(1.,.86,.64)*(exp(-dot(q-.12,q-.12)*30.)*.10))*lim*(1.+.5*held); C += ink*exp(-(1.-r)*R*3.6)*lit*.13;             // light creeps in over the edge
  }
  float w = max(px*1.1, .010+.015*lit+.006*held), str = wn((a+PI)/TAU*34., sd*40.+uTime*.12, 34.);
  C = C*cover + ink*ln(d,w)*(1.7*lit+.35+.9*held) + vec3(1.,.97,.92)*ln(d,w*.45)*pow(l,6.)*1.6 + ink*exp(-out_*3.4)*(.05+.17*str*str+.10*vB.w)*(.25+.9*lit)*(1.-cover)*smoothstep(1.05,.3,d);
  C += vec3(1.,.36,.10)*ln(d,w*1.8)*vD.y*1.8; o = vec4(C*k, max(cover*.985, .62*exp(-out_*2.6)*smoothstep(1.05,.3,d))*k);
}`), order);
  }
}
