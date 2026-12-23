import * as THREE from 'three';
import { NOISE } from './glsl';
import { BOX, type Fluid } from './Fluid';
import { Pass, PingPong, mesh, quadGeo, sceneMat, type Frame } from './util';

/**
 * Sand on a sounding plate. Left alone it settles on the nodal lines of the chamber's figure (Chladni);
 * the lights carry it off as a fluid would, hits throw it, and it finds its way back.
 */
export class Dust {
  readonly count: number;
  private pos: PingPong; private sim: Pass;
  readonly mesh: THREE.Mesh;
  readonly u = {
    uPos: { value: null as THREE.Texture | null }, uVel: { value: null as THREE.Texture | null }, uDyeT: { value: null as THREE.Texture | null },
    uBox: { value: new THREE.Vector2(BOX.x, BOX.y) }, uDt: { value: 1 / 60 }, uReset: { value: 1 },
    uFig: { value: new THREE.Vector4(2, 1.2, 0, 1.7) }, uFigGain: { value: 1 }, uGain: { value: 1 },
    uLeft: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uSide: { value: 1 }, uBack: { value: 0 }, uHush: { value: 1 },
    uLeap: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uLeapT: { value: new THREE.Vector4(9, 9, 9, 9) },
  };

  constructor(private frame: Frame, private fluid: Fluid, side: number) {
    this.count = side * side;
    this.pos = new PingPong(side, side, THREE.FloatType, THREE.NearestFilter);
    this.u.uSide.value = side;
    this.sim = new Pass({ ...frame, ...this.u }, NOISE + /* glsl */ `
uniform sampler2D uPos, uVel; uniform vec2 uBox; uniform float uDt, uReset, uTime, uDir, uFigGain, uBack; uniform vec4 uFig; uniform vec4 uHits[12]; uniform vec4 uLeap[4], uLeapT;
float fig(vec2 p){ float r = length(p), a = atan(p.y,p.x); 
  return cos(uFig.x*a)*cos(uFig.y*r*2. + .6) + .75*cos(uFig.z*a + 1.57)*cos(uFig.w*r*2. - .8) ; }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); float id = float(c.x + c.y*8192);
  vec4 s = texelFetch(uPos, c, 0); vec4 h = h41(id*.731 + 1.7);
  float period = 14. + 16.*h.x; float ph = uTime/period + h.y; float gen = floor(ph);
  float before = floor((uTime-uDt)/period + h.y);
  if (uReset > .5 || gen != before){
    vec4 g = h41(id*1.13 + gen*17.77); s = vec4((g.xy*2.-1.)*uBox, 0., 0.);
    o = s; return;
  }
  vec2 p = s.xy, v = s.zw; float r = length(p);
  vec2 f = texture(uVel, p/uBox*.5+.5).xy;
  // slide to the nodal lines
  float e = .04; float f0 = fig(p); vec2 g = (vec2(fig(p+vec2(e,0)), fig(p+vec2(0,e))) - f0)/e;
  vec2 settle = -f0*g*.17*uFigGain; settle *= min(1., .55/(length(settle)+1e-4));
  // a slow common drift, a little wander, the hole turns what is near
  vec2 tang = vec2(-p.y,p.x)/max(r,.3);
  vec2 drift = tang*(uDir*(.03 + .55*exp(-(r-.85)*1.5)) - uBack*(1.1 + 3.2*exp(-abs(r-2.4)*.5)));
  float n = vnoise(p*1.6 + h.zw*2. + uTime*.13)*TAU*2.; drift += .035*vec2(cos(n), sin(n));
  vec2 want = f*(.75+.5*h.z) + settle*exp(-length(f)*2.) + drift;
  v = mix(v, want, 1.-exp(-uDt*(4.+6.*h.w)));
  for (int i = 0; i < 12; i++){
    vec4 q = uHits[i]; if (q.w <= 0. || q.z > 1.6) continue;
    vec2 d = p-q.xy; float l = length(d)+1e-3; float x = (l - .3 - q.z*5.2)/(.28+.3*q.z);
    v += d/l*exp(-x*x)*q.w*uDt*52.*exp(-q.z*2.4)*(.4+.9*h.z);
  }
  for (int i = 0; i < 4; i++){                          // a leap parts the dust along its way
    if (uLeapT[i] > .16) continue; vec4 L = uLeap[i]; vec2 ab = L.zw-L.xy; float l2 = dot(ab,ab)+1e-4, h = clamp(dot(p-L.xy,ab)/l2, 0., 1.); if (h > uLeapT[i]/.085) continue;
    vec2 d = p-L.xy-ab*h; float l = length(d)+1e-3; v += (d/l*46. + ab/sqrt(l2)*14.)*exp(-l*l/.16)*uDt*(.4+.9*h41(id*.11).x);
  }
  if (r < 1.02) v += p/max(r,.05)*(1.02-r)*uDt*60.;
  p += v*uDt;
  o = vec4(p, v);
}`);
    const mat = sceneMat(frame, this.u, NOISE + /* glsl */ `
in vec2 aV; out vec2 vQ; out vec3 vC;
uniform sampler2D uPos, uDyeT; uniform vec2 uBox; uniform float uGain, uSide, uHush; uniform vec3 uLeft, uRight;
void main(){
  int id = gl_InstanceID, S = int(uSide); ivec2 c = ivec2(id % S, id / S);
  vec4 s = texelFetch(uPos, c, 0); vec4 h = h41(float(c.x + c.y*8192)*.731 + 1.7); vec4 g = h41(float(id)*.37 + 9.1);
  float ph = fract(uTime/(14.+16.*h.x) + h.y); float a = smoothstep(0.,.12,ph)*smoothstep(1.,.86,ph);
  vec2 v = s.zw; float sp = length(v);
  float z = (g.x-.5)*(g.x-.5)*(g.x-.5)*7.;            // most of it lies on the field, some floats
  vec3 P = vec3(s.xy, z);
  vec4 C = uVP*vec4(P,1.); vec2 dir = sp > .02 ? v/sp : vec2(1.,0.);
  vec4 D = uVP*vec4(P + vec3(dir*.02,0.),1.); vec2 sd = (D.xy/D.w - C.xy/C.w)*uHalf; sd = length(sd) > 1e-4 ? normalize(sd) : vec2(1,0);
  float big = pow(g.y, 14.);
  float w = (.56 + .26*g.z + 1.0*big)*uPx*clamp(uDist/C.w,.4,2.2); float dim = min(w/.7,1.); dim*=dim; w = max(w,.7);
  float len = w + min(sp*2.6, 11.)*uPx;
  vec2 off = sd*aV.x*(len*2.+.5) + vec2(-sd.y,sd.x)*aV.y*(w*2.+.5);
  vQ = aV*2.;
  vec3 dye = texture(uDyeT, s.xy/uBox*.5+.5).rgb; float dl = max(dye.r,max(dye.g,dye.b));
  float side = smoothstep(-5.,5.,s.x + (g.w-.5)*5.);
  vec3 rest = mix(uLeft, uRight, side); rest = mix(rest, vec3(dot(rest,vec3(.33))), .35);
  float stir = smoothstep(.12, 3.2, sp);
  vec2 e = smoothstep(uBox, uBox*.8, abs(s.xy));
  vC = rest*(.030 + .085*g.z*g.z*g.z + .42*big) * uGain;
  vC += dye*(.10 + 1.1*stir + 1.5*big)*(.35+g.z)*.62;
  vC += rest*stir*.40;
  vC *= mix(1., mix(.30, 1., smoothstep(3.2, 8.2, length(s.xy*vec2(.80,1.30)))), uHush);
  vC *= a*e.x*e.y*dim*w/len*(1. + sp*.25);
  gl_Position = vec4((C.xy/C.w + off/uHalf)*C.w, 0., C.w);
}`, /* glsl */ `in vec2 vQ; in vec3 vC; void main(){ o = vec4(vC*exp(-dot(vQ,vQ)*1.1), 0.); }`);
    this.mesh = mesh(quadGeo(this.count), mat, 3);
  }

  reset(): void { this.u.uReset.value = 1; }
  private li = 0;
  leap(ax: number, ay: number, bx: number, by: number): void { const i = this.li; this.li = (i + 1) % 4; this.u.uLeap.value[i]!.set(ax, ay, bx, by); this.u.uLeapT.value.setComponent(i, 0); }
  step(r: THREE.WebGLRenderer, dt: number): void {
    const u = this.u; u.uLeapT.value.addScalar(dt); u.uDt.value = Math.min(dt, 1 / 30);
    u.uVel.value = this.fluid.vel.a.texture; u.uDyeT.value = this.fluid.dye.a.texture;
    u.uPos.value = this.pos.a.texture; this.sim.draw(r, this.pos.b); this.pos.swap(); u.uPos.value = this.pos.a.texture;
    u.uReset.value = 0;
  }
}
