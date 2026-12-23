import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, rt, sceneMat, type Frame } from '../../render/util';
import { Batch, RINGNOISE } from './batch';
import type { Strand } from './Filament';

const STEP = 8; // fine points of the line per lamp
/** What is lit at night, in a small picture: your head, your line, the lightning of a loop. rgb light, a how well one sees. Lights lie over each other, they do not add up. */
export class Night {
  readonly target: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private gLine = quadGeo(1); private line: THREE.Mesh; private heads: THREE.Mesh; private b: Batch; private hb: Batch; private flares: THREE.Mesh; private black = new THREE.Color(0); private old = new THREE.Color();
  readonly u;
  constructor(frame: Frame, private strand: Strand, type: THREE.TextureDataType) {
    this.target = rt(4, 4, type); this.u = { uLine: { value: strand.tex }, uReach: { value: 1 }, uLevel: { value: 1 }, uSign: { value: 1 } };
    const max = (m: THREE.RawShaderMaterial) => { m.blendEquation = THREE.MaxEquation; return m; };
    this.line = mesh(this.gLine, max(sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; uniform sampler2D uLine; uniform float uReach, uSign; out vec2 vP; flat out vec4 vS; out vec3 vC;
void main(){ int i = gl_InstanceID*${STEP}, last = textureSize(uLine,0).x-1; vec4 a = texelFetch(uLine, ivec2(min(i,last),0),0), b = texelFetch(uLine, ivec2(min(i+${STEP},last),0),0); vec2 d = b.xy-a.xy; float l = length(d); vec2 t = l > 1e-5 ? d/l : vec2(1.,0.);
  vC = mix(texelFetch(uLine, ivec2(min(i,last),1),0).rgb, vec3(1.,.92,.82), .45); vP = (aV.x < 0. ? a.xy-t*uReach : b.xy+t*uReach) + vec2(-t.y,t.x)*aV.y*uReach; vS = vec4(a.xy,b.xy); gl_Position = uVP*vec4(vP,0.,1.); gl_Position.z = 0.; }`, /* glsl */ `
in vec2 vP; flat in vec4 vS; in vec3 vC; uniform float uReach, uLevel;
void main(){ vec2 d = vS.zw-vS.xy, q = vP-vS.xy; float h = clamp(dot(q,d)/max(dot(d,d),1e-9),0.,1.), x = length(q-d*h)/uReach; float f = 1.-smoothstep(.12,1.,x); f *= uLevel; o = vec4(vC*f, f); }`)), 0);
    const gh = quadGeo(2); this.hb = new Batch(gh, ['iA', 'iB'], 2);
    this.heads = mesh(gh, max(sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB; out vec2 p; flat out vec4 vA, vB; void main(){ p = aV*iA.z*1.1; vA = iA; vB = iB; gl_Position = uVP*vec4(iA.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB; void main(){ float r = length(p)/vA.z, a = atan(p.y,p.x)/TAU+.5; r *= 1.+.10*(wn(a*7., uTime*.35, 7.)-.5); float f = 1.-smoothstep(.22,1.,r); f = f*(.72+.28*f)*vA.w; o = vec4(vB.rgb*f, f); }`)), 1);
    const gf = quadGeo(12); this.b = new Batch(gf, ['iA', 'iB'], 12);
    this.flares = mesh(gf, max(sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB; out vec2 p; flat out vec4 vA, vB; void main(){ p = aV*iA.z*1.25; vA = iA; vB = iB; gl_Position = uVP*vec4(iA.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB;                         // A: x y r life   B: seed
void main(){                                            // lightning inside a cloud: a few strokes, each in another fold of it, then an afterglow
  float r = length(p)/vA.z, t = (1.-vA.w)*1.5, sd = vB.x; if (r > 1.24) discard; vec2 q = p*.50 + sd; vec2 w = vec2(fbm(q*1.2+4.,3), fbm(q*1.2+9.,3))-.5; float n = fbm(q + 1.9*w, 5), fr = 1.-abs(2.*fbm(p*1.15 + sd + w*2.6, 4)-1.);
  float edge = 1.-smoothstep(.10,1.15, r + (n-.5)*.9); edge *= edge*.4+.6; vec2 c0 = vA.z*.42*vec2(cos(sd*9.),sin(sd*9.)); float in0 = exp(-dot(p-c0,p-c0)/(vA.z*vA.z*.16)), in1 = exp(-dot(p+c0,p+c0)/(vA.z*vA.z*.13)), in2 = exp(-dot(p,p)/(vA.z*vA.z*.22));
  // a few strokes, each from another place in the cloud, then an afterglow
  float s0 = exp(-t*10.), s1 = exp(-sq((t-.20)/.05)), s2 = exp(-sq((t-.40)/.07)), glow = smoothstep(0.,.05,t)*smoothstep(1.5,.45,t); float cl = .30+1.5*n*n+.75*pow(fr,3.);
  float f = edge*cl*(6.5*s0*(.12+in0) + 6.*s1*(.10+in1) + 4.*s2*(.12+in2) + 1.45*glow); vec3 c = mix(vec3(.42,.60,1.15), vec3(.92,.96,1.12), smoothstep(1.2,5.,f)); o = vec4(c*f, min(edge*(.85*glow+.5*(s0+s1+s2)), 1.));
}`)), 2);
    this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.line, this.heads, this.flares);
  }
  begin(): void { this.b.begin(); this.hb.begin(); }
  head(x: number, y: number, r: number, k: number, c: readonly [number, number, number]): void { this.hb.set(0, x, y, Math.max(r, 0.01), k).set(1, c[0], c[1], c[2], 0).next(); }
  flare(x: number, y: number, r: number, life: number, seed: number): void { this.b.set(0, x, y, r, life).set(1, seed, 0, 0, 0).next(); }
  draw(gl: THREE.WebGLRenderer, cam: THREE.Camera, reach: number, level: number): void {
    this.b.end(this.flares); this.hb.end(this.heads); const n = this.strand.n; this.line.visible = n > 2 && reach > 0.02 && level > 0.01; this.gLine.instanceCount = Math.max(1, Math.ceil((n - 1) / STEP)); this.u.uReach.value = Math.max(reach, 0.02); this.u.uLevel.value = level;
    gl.getClearColor(this.old); const oa = gl.getClearAlpha(); gl.setClearColor(this.black, 0); gl.setRenderTarget(this.target); gl.clear(true, false, false); gl.render(this.scene, cam); gl.setClearColor(this.old, oa);
  }
  resize(w: number, h: number): void { this.target.setSize(Math.ceil((w * 270) / h), 270); }
}
