import * as THREE from 'three';
import { mesh, sceneMat, stripGeo, type Frame } from '../../render/util';
import { Batch, type RGB } from './batch';

/** All fine lines of the field in one draw. mode 0 thread, 1 flowing dots, 2 aim, 3 leap, 4 steady */
export class Lines {
  readonly mesh: THREE.Mesh; private b: Batch;
  constructor(frame: Frame, order: number, cap = 160) {
    const g = stripGeo(40, cap); this.b = new Batch(g, ['iA', 'iB', 'iC'], cap);
    this.mesh = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec3 vL; out vec3 vC; flat out vec2 vM;
vec2 at(float u){ vec2 d = iA.zw - iA.xy; return iA.xy + d*u + vec2(-d.y,d.x)*iC.x*4.*u*(1.-u); }
void main(){
  float u = aV.x/39.; vec2 p = at(u), t = at(u+.01) - at(u-.01); t /= max(length(t),1e-5);
  float w = iC.y*uUnit, px = .5/uPx*uUnit*1.45; float k = 1.;
  if (iC.z > 1.5 && iC.z < 2.5) k = mix(1., .25, u);
  if (iC.z > 2.5 && iC.z < 3.5) k = .12 + .88*u*u;
  w *= k; float dim = min(w/px, 1.); w = max(w, px);
  vL = vec3(aV.y*3.2, u, length(iA.zw-iA.xy)); vC = iB.rgb*iB.a*dim; vM = vec2(iC.z, iC.w);
  gl_Position = uVP*vec4(p + vec2(-t.y,t.x)*aV.y*w*3.2, 0., 1.); gl_Position.z = 0.;
}`, /* glsl */ `
in vec3 vL; in vec3 vC; flat in vec2 vM;
void main(){
  float u = vL.y, a = exp(-vL.x*vL.x), m = vM.x;
  if (m < .5) a *= smoothstep(0.,.25,u)*mix(1.,.25,u);
  else if (m < 1.5) { float s = fract(u*vL.z*2.6 - uTime*1.6); a *= (.22 + .78*smoothstep(.5,.15,abs(s-.5)))*smoothstep(0.,.18,u)*smoothstep(1.,.92,u); }
  else if (m < 2.5) a *= pow(1.-u, 1.2)*(.75+.25*sin(uTime*40.));
  else if (m < 3.5) { float back = smoothstep(vM.y*1.25-.35, vM.y*1.25, u); a = (a + .10*exp(-abs(vL.x)*1.2)*(1.-smoothstep(2.2,3.2,abs(vL.x))))*back; }
  else a *= smoothstep(0.,.12,u)*smoothstep(1.,.88,u);
  o = vec4(vC*a, 0.);
}`), order);
  }
  begin(): void { this.b.begin(); }
  add(ax: number, ay: number, bx: number, by: number, c: RGB, a: number, bulge = 0, sigma = 0.8, mode = 0, x = 0): void {
    if (a < 0.002) return; this.b.set(0, ax, ay, bx, by).set(1, c[0], c[1], c[2], a).set(2, bulge, sigma, mode, x).next();
  }
  end(): void { this.b.end(this.mesh); }
}
