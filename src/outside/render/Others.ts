import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
import { RINGNOISE, hue3, mix3, type RGB } from './batch';
import type { Strand } from './Filament';

/** silver to violet: never your gold */
export const cold = (h: number): RGB => mix3(hue3(h, 0.7), [0.58, 0.72, 1.05], 0.42);
const STEP = 2;
/** The line of somebody else: hollow. Two cold rails and nothing between them, where yours is one hot thread. */
export class Shade {
  readonly mesh: THREE.Mesh; private g = quadGeo(1);
  readonly u;
  constructor(frame: Frame, readonly strand: Strand, order: number) {
    this.u = { uLine: { value: strand.tex }, uLen: { value: 1 }, uCold: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: 1 }, uFrom: { value: -1 }, uHotEnd: { value: 0 }, uTell: { value: 0 } };
    const m = sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; uniform sampler2D uLine; uniform float uFrom; out vec2 vP; flat out vec4 vS; flat out vec2 vT;
void main(){ int i = gl_InstanceID*${STEP}, last = textureSize(uLine,0).x-1; vec4 a = texelFetch(uLine, ivec2(min(i,last),0),0), b = texelFetch(uLine, ivec2(min(i+${STEP},last),0),0); if (b.z < uFrom) { gl_Position = vec4(2.,2.,2.,1.); return; }
  vec2 d = b.xy-a.xy; float l = length(d), e = .30; vec2 t = l > 1e-6 ? d/l : vec2(1.,0.); vP = (aV.x < 0. ? a.xy-t*e : b.xy+t*e) + vec2(-t.y,t.x)*aV.y*e; vS = vec4(a.xy,b.xy); vT = vec2(a.z,b.z); gl_Position = uVP*vec4(vP,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 vP; flat in vec4 vS; flat in vec2 vT; uniform vec3 uCold; uniform float uLen, uGain, uFrom, uHotEnd, uTell;
void main(){
  vec2 d = vS.zw-vS.xy, q = vP-vS.xy; float h0 = dot(q,d)/max(dot(d,d),1e-12), h = clamp(h0,0.,1.), x = length(q-d*h); if (x > .30) discard; float s = mix(vT.x,vT.y,h), u = clamp(s/uLen,0.,1.), px = uUnit/uPx, on = step(abs(h0-.5),.60);
  float ends = smoothstep(0.,.30,s)*smoothstep(0.,.25,uLen-s), half_ = .043*mix(1.,.55,u)*ends, w = max(.0075,px*.62), run = wn(s*2.1+uTime*3.4, 5., 4096.);
  float seg = .16+.84*smoothstep(.20,.34,wn(s*1.9+uTime*.7, 11., 4096.));                                  // it is not whole: small gaps wander along it
  vec3 pale = mix(uCold, vec3(.86,.93,1.), .45); vec3 C = pale*exp(-sq((x-half_)/w))*on*(.55+1.1*run*run+.8*uTell)*seg*1.25 + uCold*exp(-x/.045)*(.16+.14*uTell) + uCold*exp(-x/.12)*.035*smoothstep(.30,.12,x);
  if (uHotEnd > 0.) C += vec3(.9,.95,1.)*exp(-(s-uFrom)*3.)*exp(-x/.05)*3.*uHotEnd; C *= smoothstep(uFrom-.02,uFrom+.05,s);
  o = vec4(C*uGain, 0.);
}`); m.blendEquation = THREE.MaxEquation; this.mesh = mesh(this.g, m, order); this.mesh.visible = false;
  }
  show(on: boolean): void { const n = on ? this.strand.n : 0; this.mesh.visible = n > 1; this.g.instanceCount = Math.max(1, Math.ceil((n - 1) / STEP)); this.u.uLen.value = Math.max(this.strand.len, 0.01); }
}
/** Its head: a cold splinter, and the rings you have to break. */
export class Mask {
  readonly mesh: THREE.Mesh;
  readonly u = { uAt: { value: new THREE.Vector4(0, 0, 0.24, 0) }, uCold: { value: new THREE.Vector3(1, 1, 1) }, /** rings, seconds since one broke, tell, held */ uR: { value: new THREE.Vector4(0, 9, 0, 0) }, uWay: { value: new THREE.Vector4(1, 0, 0, 0) } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*2.; gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; uniform vec4 uAt, uR, uWay; uniform vec3 uCold;
void main(){
  float r = length(p); if (r > 1.98) discard; float R = uAt.z, px = max(fwidth(p.x),1e-5), a = atan(p.y,p.x), t = uTime, win = smoothstep(1.95,.5,r), tell = uR.z, held = uR.w; vec3 pale = mix(uCold, vec3(.88,.94,1.), .55), gold = vec3(1.,.70,.30);
  vec2 q = vec2(dot(p,vec2(-uWay.y,uWay.x)), dot(p,uWay.xy)); float d = r/R;
  // a splinter of cold light, sharp where yours is round, longer the way it goes
  vec2 k2 = vec2(abs(q.x)*1.35, abs(q.y)*.92); float dm = pow(pow(k2.x,.74)+pow(k2.y,.74), 1./.74)/R; vec3 C = vec3(.90,.95,1.05)*4.2*smoothstep(1.0,.30,dm) + pale*1.5*exp(-dm*dm*1.1) + uCold*exp(-d*1.15)*.55*(1.+.7*tell) + uCold*exp(-r*2.3)*.12*win;
  vec2 g = vec2(p.x+p.y, p.x-p.y)*.7071; float w = px*1.1+.006; C += pale*(exp(-abs(g.x)/w)*exp(-abs(g.y)*3.6)+exp(-abs(g.y)/w)*exp(-abs(g.x)*3.6))*(.34+.5*tell)*win;
  float A = .60*exp(-d*d*.45);
  for (int i = 0; i < 4; i++){ float k = float(i); if (k >= uR.x) break; float Q = .37+.105*k, dir = mod(k,2.) < .5 ? 1. : -1., b = fract(a/TAU + dir*t*(.10-.018*k) + k*.31); float gap = smoothstep(.0,.03,b)*smoothstep(1.,.97,b)*smoothstep(.0,.02,abs(b-.5)); float l = ln(r-Q, max(px*.85,.0105)); C += mix(pale, gold, held)*l*gap*(1.25+.5*tell+.8*held) + mix(uCold,gold,held)*exp(-abs(r-Q)*38.)*.14; }
  // one breaks: it flies apart in pieces
  float T = uR.y; if (T < .7) { float k = T/.7, Q = (.37+.105*uR.x)*(1.+1.5*(1.-exp(-T*4.))), id = floor((a/TAU+.5)*14.), h = h11(id*3.1+7.), f = fract((a/TAU+.5)*14.); float y = r-Q*(1.+.35*(h-.5)*k*2.); C += mix(gold,vec3(1.),.35)*ln(y, max(px,.013))*smoothstep(.5,.5-.34*(1.-.7*k), abs(f-.5))*4.5*pow(1.-k,1.6); }
  o = vec4(C, clamp(A,0.,1.))*uAt.w;
}`), order); this.mesh.visible = false;
  }
}
