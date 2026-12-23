import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { Batch } from './batch';

/** The stars you have made, and what they become. */
export class Heaven {
  readonly group = new THREE.Group(); readonly b: Batch; readonly jewels: THREE.Mesh; private gal: THREE.Mesh; private sun: THREE.Mesh;
  readonly u = { /** seen from so many times as far */ uFar: { value: 1 }, uSun: { value: new THREE.Vector4(0, 0, 0, 0) }, uSpan: { value: new THREE.Vector2(10, 5.7) } };
  constructor(frame: Frame, order: number) {
    const g = quadGeo(160); this.b = new Batch(g, ['iA', 'iB'], 160, (d, o) => d[0]![o + 2]! * 9);
    this.jewels = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB; out vec2 p; flat out vec4 vB; flat out float vR;
void main(){ p = aV*iA.z*9.; vB = iB; vR = iA.z; gl_Position = uVP*vec4(iA.xy+p,0.,1.); gl_Position.z = 0.; }`, /* glsl */ `
in vec2 p; flat in vec4 vB; flat in float vR;
void main(){ float r = length(p)/vR, px = max(fwidth(p.x),1e-5)/vR; if (r > 8.9) discard; vec2 q = abs(p)/vR; float w = max(px,.10);
  float a = exp(-r*r*1.8)*1.5 + exp(-r*1.1)*.13 + (exp(-q.x/w)*exp(-q.y*.62) + exp(-q.y/w)*exp(-q.x*.62))*.42;
  o = vec4(mix(vB.rgb, vec3(1.,.95,.9), exp(-r*r*2.5)*.7)*a*vB.a*smoothstep(8.9,4.,r), 0.); }`), order);
    const full = /* glsl */ `in vec2 aV; out vec2 p; uniform vec2 uSpan; uniform vec4 uSun; uniform float uFar; void main(){ p = (aV*uSpan*1.03 - uSun.xy)*uFar; gl_Position = vec4(aV*1.03,0.,1.); }`;
    this.gal = mesh(quadGeo(1), sceneMat(frame, this.u, full, NOISE + /* glsl */ `
in vec2 p; uniform vec4 uSun; uniform float uFar;
void main(){                                            // a still, dark galaxy, lit only from its middle
  float o1 = uSun.z; float c = cos(.42), s = sin(.42); vec2 q = mat2(c,-s,s,c)*p; q.y /= .40; float r = length(q), a = atan(q.y,q.x) - uTime*.012;
  vec2 u = vec2(cos(a),sin(a)); float lr = log(r+.35); float w = 2.35*lr; vec2 sp = vec2(cos(a+w), sin(a+w));
  vec2 P = q*.75; float n = fbm(P + 1.4*vec2(fbm(P*1.3+4.,3), fbm(P*1.3+9.,3)) + sp*.7, 5), m = fbm(sp*3.2 + q*1.1 + 20., 6);
  float arm = .5+.5*cos(2.*(a+w) + (n-.5)*4.2); arm = pow(arm, 2.2); float fall = exp(-r*.34)*smoothstep(11.5,5.,r)*smoothstep(.2,1.4,r);
  float lane = smoothstep(.42,.66,m + .20*arm - .12); vec3 tint = mix(vec3(1.,.66,.30), vec3(.20,.32,.85), smoothstep(.8,6.5,r));
  vec3 C = tint*(arm*(.10+3.*n*n)*.62 + .07*n)*fall*(1.-.80*lane)*1.55; float g = h21(floor(p*62.)); C += tint*step(.994,g)*arm*fall*2.2*h21(floor(p*62.)+7.)*smoothstep(3.,1.,uFar);
  float A = clamp(smoothstep(11.5,3.,r)*(.62+.30*lane),0.,.95); float k = smoothstep(0.,1.,o1); float open = smoothstep(o1*13., o1*13.-3., r); k *= smoothstep(26.,9.,uFar); o = vec4(C*k*open, A*k*open);
}`), order + 1);
    this.sun = mesh(quadGeo(1), sceneMat(frame, this.u, full, NOISE + /* glsl */ `
in vec2 p; uniform vec4 uSun;
void main(){                                            // everybody
  float o1 = uSun.z, j = uSun.w; float r = length(p), a = atan(p.y,p.x); float R = .10*j + .62*o1; if (R < .004) { o = vec4(0.); return; }
  float d = r/R; vec2 u = vec2(cos(a),sin(a)); float gr = fbm(p*7./max(R*1.4,.2) + uTime*.05, 3);
  float disc = smoothstep(1.06,.82,d); float mu = sqrt(max(1.-d*d,0.)); vec3 C = mix(vec3(1.,.70,.32), vec3(1.,.95,.84), smoothstep(0.,.7,mu))*disc*(3.2+4.5*mu)*(.90+.20*gr);
  float x = max(r-R,0.); float st = fbm(u*3.4 + vec2(uTime*.02, x*.10), 4), fi = vnoise(u*17. + 3.);
  C += vec3(1.,.80,.50)*(exp(-x/(R*.55+.02))*1.15*(.6+.8*st) + .16*o1/(1.+x*x*.9)*(.6+.8*st) + exp(-x*.8)*pow(fi,2.)*st*.16*o1)*(1.-disc);
  o = vec4(C*max(j,o1), disc*max(o1,j));
}`), order + 8);
    this.group.add(this.jewels, this.gal, this.sun);
  }
  open(on: boolean): void { this.gal.visible = this.sun.visible = on; }
}
