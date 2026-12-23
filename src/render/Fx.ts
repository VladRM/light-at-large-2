import * as THREE from 'three';
import { mesh, quadGeo, sceneMat, type Frame } from './util';

/** Flash and fine rings of the hits, the reticle, and the slow circle that goes out when time comes round. */
export class Fx {
  readonly group = new THREE.Group();
  readonly u = { uTarget: { value: new THREE.Vector4(0, 0, 0, 0) }, uTower: { value: new THREE.Vector3() }, uShow: { value: 1 }, uRoundAge: { value: 99 }, uLayerAge: { value: 99 }, uRoundCol: { value: new THREE.Vector3(0.4, 0.7, 1) }, uHitZ: { value: new Array<number>(12).fill(0) } };
  private planes: THREE.Mesh;
  constructor(frame: Frame) {
    this.group.add(mesh(quadGeo(12), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; flat out vec4 H; flat out vec3 vC; uniform float uHitZ[12]; void main(){ H = uHits[gl_InstanceID]; vC = uHitCol[gl_InstanceID];
  if (H.w == 0. || H.z > .75) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float S = 1.0 + 1.6*(1.-exp(-H.z*7.)); p = aV*S*max(sqrt(abs(H.w)),.35); gl_Position = uVP*vec4(vec3(H.xy + p, uHitZ[gl_InstanceID]),1.); }`, /* glsl */ `
in vec2 p; flat in vec4 H; flat in vec3 vC; uniform float uShow; void main(){
  float s = max(sqrt(abs(H.w)),.35), r = length(p)/s, t = H.z, a = atan(p.y,p.x), px = max(uUnit, fwidth(p.x)*.72)/s;
  #define LN(d,w) exp(-sq((d)/(px*(w))))
  float gone = smoothstep(.42,.12,t); float R1 = .62 + 1.55*(1.-exp(-t*7.5));
  float c = LN(r-R1, .72)*.95*gone*exp(-t*3.);
  c += exp(-r*r/(.10+.25*t))*2.1*exp(-t*9.)*smoothstep(.6,1.3,length(H.xy));    // nothing shines inside the hole
  // fine rays which leave the ring
  float k = 28.; float an = abs(fract(a/6.28318*k + H.x)-.5)/k*6.28318*r; float hh = fract(sin(floor(a/6.28318*k + H.x + 0.)*12.9898+H.y)*43758.5453);
  float r0 = .74 + 1.3*(1.-exp(-t*7.)), l = .08+.26*hh; c += LN(an,.7)*smoothstep(r0-l,r0,r)*smoothstep(r0+.03,r0,r)*gone*1.1*hh;
  o = vec4(mix(vC, vec3(1.,.97,.92), clamp(.55 + r*.4 - .3*step(r,.5), 0., 1.))*c*abs(H.w)*uShow, 0.); }`), 12));

    this.group.add(mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uTarget; void main(){ p = aV*.34; gl_Position = uVP*vec4(uTarget.xy+p,0.,1.); }`, /* glsl */ `
in vec2 p; uniform vec4 uTarget; uniform float uShow; void main(){ float r = length(p), px = max(uUnit, fwidth(p.x)*.72); float a = atan(p.y,p.x) + uTime*.25;
  float k = abs(fract(a/6.28318*3.)-.5)*2.; float c = exp(-sq((r-.15)/(px*.8)))*smoothstep(.45,.55,k); c += exp(-r*r/(px*px*2.2))*.9;
  o = vec4(vec3(.62,.84,1.)*c*.34*uTarget.w*uShow, 0.); }`), 13));

    this.group.add(mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform float uRoundAge; void main(){ p = aV*13.; gl_Position = uRoundAge > 3.5 ? vec4(2.,2.,2.,1.) : uVP*vec4(p,0.,1.); }`, /* glsl */ `
in vec2 p; uniform float uRoundAge, uShow; uniform vec3 uRoundCol; void main(){ float r = length(p), t = uRoundAge, px = max(uUnit, fwidth(p.x)*.72); float R = .85 + 11.*(1.-exp(-t*.62));
  float c = exp(-sq((r-R)/(px*.8)))*.16 + smoothstep(R-1.6,R,r)*step(r,R)*.004; o = vec4(uRoundCol*c*exp(-t*1.15)*smoothstep(3.5,2.5,t)*step(.86,r)*uShow, 0.); }`), 4));

    // the chamber opens: a wide soft swell of light which leaves the hole and lights the new stars as it passes them
    this.group.add(mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform float uLayerAge; void main(){ p = aV*15.; gl_Position = uLayerAge > 1.8 ? vec4(2.,2.,2.,1.) : uVP*vec4(p,0.,1.); }`, /* glsl */ `
in vec2 p; uniform float uLayerAge, uShow; void main(){ float r = length(p), t = uLayerAge, px = max(uUnit, fwidth(p.x)*.72), R = 13.*t, x = r-R;
  float c = exp(-sq(x/(px*2.2)))*.13 + (x < 0. ? exp(x*2.6) : exp(-x*7.))*.050; vec3 k = mix(vec3(1.,.70,.36), vec3(.45,.75,1.), smoothstep(0.,7.,r));
  o = vec4(k*c*smoothstep(1.3,.2,t)*smoothstep(.85,1.1,r)*uShow, 0.); }`), 4));

    // storeys of the tower: one fine ring for each round of time, and the stem of light they turn about
    this.planes = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; flat out float vK; uniform vec3 uTower; void main(){ float k = float(gl_InstanceID); vK = k; p = aV*vec2(9.6,9.6); gl_Position = uVP*vec4(p, k*uTower.x*uTilt, 1.); }`, /* glsl */ `
in vec2 p; flat in float vK; uniform vec3 uTower; void main(){ float r = length(p), a = atan(p.y,p.x); float w = max(fwidth(r), 1e-4); 
  float c = exp(-sq((r-9.)/(w*.8)))*.30; float d = abs(fract(a/6.28318*64.)-.5)/64.*6.28318*r; c += exp(-sq(d/(max(fwidth(d),1e-4)*.8)))*smoothstep(8.62,8.64,r)*smoothstep(8.88,8.86,r)*.30;
  c += smoothstep(5.,9.,r)*step(r,9.)*.010; c += exp(-sq((r-.86)/(w*.8)))*.16*step(.5,vK);
  o = vec4(mix(vec3(.12,.75,.62), vec3(.32,.30,1.), smoothstep(-6.,6.,p.x))*c*uTower.y, 0.); }`), 4);
    this.group.add(this.planes);
  }
  tower(storey: number, count: number, gain: number): void { this.u.uTower.value.set(storey, gain, 0); (this.planes.geometry as THREE.InstancedBufferGeometry).instanceCount = count + 1; this.planes.visible = gain > 0.003; }
}
