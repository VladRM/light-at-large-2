import * as THREE from 'three';
import { mesh, quadGeo, type Frame } from '../../render/util';
import { Copies, copyMat } from './tile';

/** "Fly round this": a ring of points, and a light which does it. */
export class Hint {
  readonly mesh: THREE.Mesh; private g = quadGeo(1); private cp = new Copies(); readonly u = { uAt: { value: new THREE.Vector4(0, 0, 1, 0) }, uRun: { value: 0 }, /** two lights do it, half the way each */ uTwo: { value: 0 } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(this.g, copyMat(frame, this.u, this.cp, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*(uAt.z+.8); gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, /* glsl */ `
in vec2 p; uniform vec4 uAt; uniform float uRun, uTwo;
void main(){
  float r = length(p), R = uAt.z, px = max(fwidth(p.x),1e-5); if (abs(r-R) > .78) discard; float a = atan(p.y,p.x)/TAU, N = floor(R*TAU/.24), f = (fract(a*N)-.5)/N*TAU*R; float back = uTwo > .5 ? fract((uRun-a)*2.)*.5 : fract(uRun-a);     // how long ago the light was here
  float dot_ = exp(-(f*f+sq(r-R))/sq(max(.021,px))); float tail = exp(-back*3.4)*smoothstep(0.,.004,back), x = abs(r-R); vec2 h = vec2(cos(uRun*TAU),sin(uRun*TAU))*R; float d = uTwo > .5 ? min(length(p-h),length(p+h)) : length(p-h);
  vec3 warm = vec3(1.,.88,.66), C = mix(vec3(.62,.76,1.),warm,tail)*dot_*(.42+1.3*tail) + warm*(exp(-sq(x/max(.013*(.3+tail),px*.7)))*1.5 + exp(-x/.05)*.20)*pow(tail,1.6) + vec3(1.,.95,.86)*(3.2*exp(-d*d/.0032) + .30*exp(-d/.09));
  o = vec4(C*uAt.w*smoothstep(.78,.5,abs(r-R)), 0.);
}`), order);
  }
  place(): void { const a = this.u.uAt.value; this.g.instanceCount = this.cp.cover(a.x, a.y, a.x, a.y, a.z + 0.8); }
}
