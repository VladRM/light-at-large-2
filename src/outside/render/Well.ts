import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { RINGNOISE } from './batch';

/** The dark sun. Its edge is exactly at r: black inside, a burning hair of light round it, a gap, then all that is on its way down. The sky itself is bent in Sky (uLens). */
export class Well {
  readonly mesh: THREE.Mesh;
  readonly u = { uWell: { value: new THREE.Vector4(0, 0, 1, 0) }, /** pull, heat of a fall, opening 0..1, time that runs faster when it draws */ uW: { value: new THREE.Vector4() } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uWell; void main(){ p = aV*uWell.z*5.2; gl_Position = uVP*vec4(uWell.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; uniform vec4 uWell, uW;
void main(){
  float R = uWell.z, r = length(p), d = r/R; if (d > 5.15) discard; float px = max(fwidth(p.x),1e-5), pull = uW.x, heat = uW.y, op = uW.z, t = uW.w, a = atan(p.y,p.x);
  const vec3 HOT = vec3(1.,.94,.84), GLD = vec3(1.,.58,.18), EMB = vec3(1.,.20,.045), VIO = vec3(.42,.13,.62);
  float cover = smoothstep(R+px*.5, R-px*.5, r), out_ = 1.-cover; vec3 C = vec3(0.);
  // the plane in which everything goes down is tilted a little; it never covers the edge
  float ca = cos(.42), sa = sin(.42); vec2 q = mat2(ca,-sa,sa,ca)*p; q.y /= .80; float D = length(q)/R, A = atan(q.y,q.x)/TAU, lr = log(max(D,.6));
  float near = sin(A*TAU);                              // which side is ours
  float tw = A + .55*lr; float n1 = wn((tw - t*.060)*64., lr*7. + t*.55, 64.), n2 = wn((tw - t*.045)*23., lr*4. + t*.42, 23.), n3 = wn((tw - t*.030)*7., lr*2.2 + t*.25, 7.);
  float fil = pow(n1,3.)*1.5 + pow(n2,2.4)*1.25 + .10; fil *= .30+1.15*n3;
  float env = smoothstep(1.26,1.44,D)*exp(-(D-1.40)*2.05)*1.6 + smoothstep(1.35,1.9,D)*exp(-max(D-1.7,0.)*1.15)*.16; env *= smoothstep(4.9,3.2,D);
  float beam = .42 + 1.25*pow(.5+.5*cos(A*TAU - 2.75), 1.7);   // the side which comes towards us is brighter
  vec3 col = mix(HOT, GLD, smoothstep(1.26,1.50,D)); col = mix(col, EMB, smoothstep(1.42,1.95,D)); col = mix(col, VIO, smoothstep(1.85,2.9,D));
  C += col*fil*env*beam*(.95+.75*pull+2.*heat+2.2*op)*out_;
  // what falls between the disc and the edge: a few bright threads
  float in_ = wn((A + 1.1*lr - t*.16)*19., lr*9. + t*2.4, 19.); C += GLD*pow(in_,7.)*smoothstep(1.02,1.10,d)*smoothstep(1.50,1.28,D)*(.55+1.6*pull)*out_;
  // the edge
  float w = max(px*.95, .0105), x = r-R; float br = .82+.18*sin(t*1.3)+.55*pull+1.8*heat; C += mix(HOT, GLD, .22)*ln(x-w*.55, w)*(3.0+1.9*beam)*br + GLD*exp(-max(x,0.)/(.052*R))*out_*(.42+.30*beam)*br + EMB*exp(-max(x,0.)/(.22*R))*out_*.10*br;
  C += mix(HOT,GLD,.4)*ln(x-.085*R, max(px*.8,.006))*.34*beam*out_;                                        // its first echo
  // how far it reaches when it draws: hair-fine threads
  float th = wn((a/TAU + .30*log(d+.01) - t*.012)*120., log(d+.01)*2.2 + t*1.6, 120.); C += mix(EMB,VIO,smoothstep(1.4,3.6,d))*pow(th,10.)*pull*.75*smoothstep(1.5,2.2,d)*smoothstep(5.,2.6,d);
  float dark = max(cover, .72*exp(-max(d-1.,0.)*1.05)*smoothstep(5.,2.,d));
  // … and at the end it opens: the dark was a lid
  if (op > .001) { float k = smoothstep(0.,.55,op), rr = r/(R*max(k,.02)); C += (HOT*5.*exp(-rr*rr*3.) + GLD*1.5*exp(-rr*1.5))*k*cover*(1.+k); C *= mix(1., .0, smoothstep(.45,.85,op)); dark *= 1.-smoothstep(.30,.75,op); }
  o = vec4(C, dark)*uWell.w;
}`), order); this.mesh.visible = false;
  }
}
