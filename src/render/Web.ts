import * as THREE from 'three';
import { NOISE } from './glsl';
import { mesh, sceneMat, type Frame } from './util';

/** A repeatable random. */
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
type P3 = [number, number, number];
const GAL = 4800, HAZE = 2200, GRAIN = 26000, SC = 0.62; // SC: size of the web against our galaxy

/** The cosmic web round our galaxy, laid out in the axes of the last camera: x right, y up, z towards us. */
export class Web {
  readonly group = new THREE.Group();
  readonly u = { uFrame: { value: new THREE.Matrix3() }, uOrigin: { value: new THREE.Vector3() }, uShow: { value: 0 }, uAll: { value: 0 }, uOurs: { value: new THREE.Vector4() } };
  constructor(frame: Frame) {
    const r = rng(20261), g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.28318 * r());
    // knots of the web, not too near each other; we live on a thread between the first two
    const node: P3[] = [[-420, -210, -260], [470, 250, 120], [-90, 520, -500], [120, -560, -300]];
    for (let guard = 0; node.length < 90 && guard < 9000; guard++) {
      const p: P3 = [(r() * 2 - 1) * 2900, (r() * 2 - 1) * 1750, -4200 + r() * 5900];
      if (node.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1], (p[2] - q[2]) * 0.8) > 500) && Math.hypot(p[0], p[1]) > 150) node.push(p);
    }
    const edge: P3[] = [[0, 1, 2.6]]; const seen = new Set(['0-1']);
    node.forEach((p, i) => {
      const near = node.map((q, j) => [j, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])] as const).filter((e) => e[0] !== i).sort((a, b) => a[1] - b[1]).slice(0, 3);
      for (const [j, d] of near) { const k = i < j ? `${i}-${j}` : `${j}-${i}`; if (!seen.has(k) && d < 1700) { seen.add(k); edge.push([i, j, 0.35 + r()]); } }
    });
    const total = edge.reduce((s, e) => s + e[2], 0), bow = edge.map((): P3 => [g() * 90, g() * 90, g() * 90]);
    const onEdge = (s: number): P3 => {
      let x = r() * total, i = 0; while (i < edge.length - 1 && x > edge[i]![2]) x -= edge[i++]![2];
      const a = node[edge[i]![0]]!, b = node[edge[i]![1]]!, B = bow[i]!, c = i === 0 ? 0 : 1; let t = r(); t += 0.12 * Math.sin(t * 6.283);
      const k = Math.sin(t * Math.PI), w = s * (1.25 - 0.75 * k);
      return [0, 1, 2].map((j) => SC * (a[j]! + (b[j]! - a[j]!) * t + B[j]! * k * c + g() * w)) as P3;
    };
    const loose = (): P3 => [SC * (r() * 2 - 1) * 2900, SC * (r() * 2 - 1) * 1700, SC * (-4200 + r() * 5500)];
    const geo = (n: number, place: (i: number) => [number, number, number, number]) => {
      const q = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(place(i), i * 4);
      q.setAttribute('aV', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2)); q.setIndex([0, 1, 2, 2, 1, 3]);
      q.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); q.instanceCount = n; return q;
    };
    const head = /* glsl */ `in vec2 aV; in vec4 iP; uniform mat3 uFrame; uniform vec3 uOrigin; uniform float uShow, uAll; uniform vec4 uOurs;
#define OFF { gl_Position = vec4(2.,2.,2.,1.); return; }
#define FOC 3.4874
`;
    // gas: long soft threads of violet and blue
    this.group.add(mesh(geo(HAZE, () => [...onEdge(20), 30 + 60 * r()]), sceneMat(frame, this.u, head + /* glsl */ `out vec2 q; flat out vec3 vC;
void main(){ q = aV; vC = vec3(0.); vec4 C = uVP*vec4(uOrigin + uFrame*iP.xyz, 1.); if (C.w < 60.) OFF
  float s = iP.w/C.w, k = fract(iP.w*7.31); vC = mix(vec3(.10,.16,.52), vec3(.34,.12,.46), k)*(.009+.011*k)*uShow*(1.+.9*uAll)*smoothstep(300.,1000.,C.w)*smoothstep(4700.,1900.,C.w);
  gl_Position = vec4(C.xy/C.w + aV*s*vec2(uHalf.y/uHalf.x,1.)*FOC, 0., 1.); }`, /* glsl */ `in vec2 q; flat in vec3 vC; void main(){ float r2 = dot(q,q); o = vec4(vC*max(exp(-r2*4.)-.0183,0.), 0.); }`), 1.2));
    // the countless ones: a pixel each
    this.group.add(mesh(geo(GRAIN, () => [...(r() < 0.86 ? onEdge(r() < 0.6 ? 17 : 44) : loose()), r()]), sceneMat(frame, this.u, head + /* glsl */ `out vec2 q; flat out vec3 vC;
void main(){ q = aV*2.; vC = vec3(0.); vec4 C = uVP*vec4(uOrigin + uFrame*iP.xyz, 1.); if (C.w < 120.) OFF
  float m = pow(iP.w, 7.), s = max((.85 + .75*m)*uPx, .8);
  vC = mix(vec3(1.,.72,.50), vec3(.52,.66,1.), smoothstep(.2,.75,fract(iP.w*17.7)))*(.045 + .5*m)*uShow*(1.+1.2*uAll)*smoothstep(250.,700.,C.w)*smoothstep(5100.,1600.,C.w);
  gl_Position = vec4(C.xy/C.w + aV*2.*s/uHalf, 0., 1.); }`, /* glsl */ `in vec2 q; flat in vec3 vC; void main(){ o = vec4(vC*exp(-dot(q,q)), 0.); }`), 1.3));
    // galaxies of every kind; the first is ours. w: radius
    this.group.add(mesh(geo(GAL, (i) => {
      let p: P3 = [0, 0, 0]; if (i) do p = r() < 0.92 ? onEdge(r() < 0.3 ? 24 : 58) : loose(); while (Math.hypot(p[0], p[1]) < 64 && p[2] > -900);
      return [...p, 2.2 + 4.6 * r() + 17 * Math.pow(r(), 6)];
    }), sceneMat(frame, this.u, NOISE + head + /* glsl */ `
out vec2 q; flat out vec4 H; flat out vec3 vC, vW; flat out float vPx;
void main(){
  bool ours = gl_InstanceID == 0; float id = float(gl_InstanceID); H = ours ? vec4(.2,.7,.2,.2) : h41(id*1.93+4.1); vec4 g = h41(id*.77+31.); q = aV*1.15; vC = vW = vec3(0.); vPx = 0.;
  vec4 C = uVP*vec4(uOrigin + uFrame*iP.xyz, 1.); if (C.w < 40.) OFF
  float s = (ours ? uOurs.x : iP.w)/C.w*FOC*uHalf.y; vPx = s; float S = max(s, 1.6*uPx); float gain = min(s/(1.6*uPx), 1.);
  gain = ours ? uOurs.y : gain*gain*uShow*smoothstep(95.*uPx, 40.*uPx, s)*smoothstep(5100., 1900., C.w); if (gain < .001) OFF
  float ro = g.x*TAU, inc = H.x > .72 ? mix(.55, 1., g.y) : mix(.16, 1., g.y); if (ours) { ro = uOurs.z; inc = uOurs.w; }
  vec2 d = vec2(q.x, q.y*inc); float c = cos(ro), n = sin(ro); d = vec2(c*d.x - n*d.y, n*d.x + c*d.y);
  float t = g.z; vC = t < .45 ? mix(vec3(.24,.46,1.), vec3(.30,.80,.95), t/.45) : t < .75 ? mix(vec3(.50,.34,1.), vec3(.95,.38,.72), (t-.45)/.3) : mix(vec3(1.,.62,.34), vec3(1.,.80,.55), (t-.75)/.25);
  if (ours) vC = vec3(.40,.62,1.); vW = vec3(1.,.80,.56); float k = gain*(1.+1.5*uAll)*(ours ? 1.2 : .55+.6*g.w); vC *= k; vW *= k;
  gl_Position = vec4(C.xy/C.w + d*S/uHalf, 0., 1.);
}`, NOISE + /* glsl */ `
in vec2 q; flat in vec4 H; flat in vec3 vC, vW; flat in float vPx;
void main(){
  float r = length(q); if (r > 1.) discard; vec3 c;
  if (vPx < 2.2*uPx) c = mix(vC, vW, .4)*exp(-r*r*3.2)*.8;
  else if (H.x > .72) c = mix(vW, vC, .25)*(exp(-r*7.)*1.7 + exp(-r*3.)*.14);             // elliptical
  else {                                                                                    // spiral
    float a = atan(q.y,q.x), arms = H.y < .68 ? 2. : 3., w = (H.z < .5 ? 1. : -1.)*mix(2.2,4.2,H.w);
    float k = .5+.5*cos(arms*a + arms*w*log(r+.05)), clump = .55 + .9*vnoise(q*7.+H.xy*40.);
    float bar = H.y > .45 && H.y < .62 ? exp(-abs(q.y)*22.)*exp(-pow(r/.24,4.))*.8 : 0.;
    c = vC*exp(-r*3.1)*(.10 + .95*pow(k, 2.4)*clump*smoothstep(.04,.22,r)) + vW*(exp(-r*13.)*1.9 + bar) + mix(vC,vW,.5)*exp(-r*5.)*.16;
  }
  o = vec4(c*smoothstep(1., .7, r), 0.);
}`), 1.4));
  }
}
