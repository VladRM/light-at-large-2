import * as THREE from 'three';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';

/** The reach round you, in three arcs that fill, and the mark on the one you would become. */
export class Ring {
  readonly group = new THREE.Group();
  readonly u = {
    uAt: { value: new THREE.Vector4(0, 0, 1, 0) }, uFill: { value: 0 }, uCount: { value: 0 }, uReady: { value: 0 }, uWant: { value: 3 }, uTrap: { value: 0 }, uPing: { value: 0 },
    uAim: { value: new THREE.Vector4(0, 0, 0.3, 0) }, uPop: { value: 1 },
  };
  constructor(frame: Frame, order: number) {
    const LN = 'float ln(float d, float w){ float x = d/w; return exp(-x*x); }\nconst vec3 GOLD = vec3(1.,.60,.17);\n';
    this.group.add(mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*(uAt.z+.9); gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, LN + /* glsl */ `
in vec2 p; uniform vec4 uAt; uniform float uFill, uCount, uReady, uPing, uWant, uTrap;
void main(){
  float r = length(p), R = uAt.z, x = r-R; if (abs(x) > .88) discard; float px = max(fwidth(p.x),1e-5), w = max(px*.85,.0085);
  float sa = fract(.25 - atan(p.y,p.x)/TAU + 1.), s3 = sa*uWant, id = floor(s3), f = fract(s3); float gap = min(f,1.-f)*TAU/uWant*R;
  float on = clamp(uFill-id,0.,1.); float open = uWant < 1.5 ? 1. : smoothstep(.055,.055+px*1.5,gap);
  vec3 ink = mix(vec3(.62,.76,1.), vec3(1.,.93,.80), on); ink = mix(ink, GOLD*1.35, uReady); ink = mix(ink, vec3(1.,.16,.12)*1.2, uTrap);
  float a = ln(x, w)*open*(.17 + .75*on + .8*uReady + .8*uPing*on);
  a += ln(x, .035)*open*(.10*on + .22*uReady);
  float glow = exp(-abs(x)*(x > 0. ? 6.5 : 4.))*(.035*clamp(uFill/uWant,0.,1.) + .10*uReady*(1.+.25*sin(uTime*7.)) + .10*uPing)*smoothstep(.86,.30,abs(x));
  o = vec4(ink*(a+glow)*uAt.w, 0.);
}`), order), mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAim; void main(){ p = aV*(uAim.z*3.+.5); gl_Position = uVP*vec4(uAim.xy+p,0.,1.); gl_Position.z = 0.; }`, LN + /* glsl */ `
in vec2 p; uniform vec4 uAim; uniform float uReady, uPop, uCount;
void main(){
  float r = length(p), px = max(fwidth(p.x),1e-5), R = uAim.z*(1.62 + 1.5*uPop) + .05; float a = atan(p.y,p.x) + uTime*.35 + uPop*1.6; float k = abs(fract(a/TAU*4.)-.5)*TAU/4.*R;
  float arc = smoothstep(R*.34, R*.34-px*2., k); float t = ln(r-R, max(px,.0115))*arc;
  vec3 ink = mix(vec3(.92,.93,1.)*.95, GOLD*1.9, uReady);
  ink *= mix(.32, 1., clamp(uCount,0.,1.)); o = vec4(ink*(t*1.15 + exp(-abs(r-R)*7.)*smoothstep(R+.45,R+.1,r)*.05*(1.+uReady))*uAim.w, 0.);
}`), order + 5));
  }
}
