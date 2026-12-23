import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { Pass, mesh, quadGeo, rt, sceneMat, type Frame, type Uniforms } from '../../render/util';
import { RINGNOISE } from './batch';
import type { Strand } from './Filament';
import { Copies, TILE, copyMat } from './tile';

/** Noise which repeats after N cells, so that a sky can be put next to itself without a seam. */
const LOOPNOISE = /* glsl */ `
float pn(vec2 p, vec2 N, float k){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); vec2 a = mod(i,N)+k, b = mod(i+1.,N)+k; return mix(mix(h21(a),h21(vec2(b.x,a.y)),f.x), mix(h21(vec2(a.x,b.y)),h21(b),f.x), f.y); }
float pf(vec2 p, vec2 N, int oct){ float a = .5, s = 0., k = 3.; for (int i = 0; i < oct; i++){ s += a*pn(p,N,k); p = p*2.+vec2(.37,.71); N *= 2.; k += 131.; a *= .5; } return s; }
`;
/** One tile of a world without an edge. */
export class TileSky {
  readonly target: THREE.WebGLRenderTarget; private pass: Pass;
  constructor(frame: Frame, sky: Uniforms, type: THREE.TextureDataType) {
    this.target = rt(576, 346, type); this.target.texture.wrapS = this.target.texture.wrapT = THREE.RepeatWrapping;
    this.pass = new Pass({ uFlow: frame.uFlow, uLeft: sky.uLeft!, uRight: sky.uRight! }, NOISE + LOOPNOISE + /* glsl */ `
uniform float uFlow; uniform vec3 uLeft, uRight;
void main(){
  vec2 N = vec2(2.,2.), p = uv*N; float t = uFlow*.010;
  vec2 w1 = vec2(pf(p+vec2(t,.31),N,4), pf(p+vec2(.77,-t*.8),N,4))-.5, w2 = vec2(pf(p*2.+w1*2.4+vec2(.13,t*1.4),N*2.,4), pf(p*2.+w1*2.4+vec2(-t,.92),N*2.,4))-.5;
  float f = pf(p+w2*1.3+w1*1.1,N,6), fil = 1.-abs(2.*pf(p*2.+w2*2.6+.5,N*2.,5)-1.), cloud = smoothstep(.33,.92,f+w2.x*.25), veil = pow(fil,5.)*smoothstep(.34,.66,f);
  float side = .5+.5*sin(TAU*(uv.x+.35*uv.y*2.*.5)+w1.x*5.+w2.x*2.); vec3 base = mix(uLeft,uRight,side), alt = mix(uLeft.zyx*vec3(.4,.9,1.6)+vec3(0.,.006,.02), uRight.xzy*vec3(.5,.35,1.)+uRight*.55, side);
  float dust = smoothstep(.30,.86,pf(p*2.-w1*1.4+.31,N*2.,4)); float big = smoothstep(.40,.66,pf(p+w1*.9+vec2(.21,.63),N,3)); vec3 c = (base*(cloud*cloud*2.4+.02) + alt*veil*1.3 + base*cloud*veil*3.)*(.05+1.5*big*big);
  float wisp = pf(vec2(p.x*4.+w2.x*7.,p.y*8.+w2.y*7.),N*vec2(4.,8.),4), comb = 1.-abs(2.*pf(vec2(p.x*2.+w2.y*5.,p.y*10.+w1.x*9.),N*vec2(2.,10.),4)-1.); c *= mix(.40,1.35,smoothstep(.22,.78,wisp))*(.78+.55*pow(comb,4.)); c *= 1.-.80*dust;
  float lum = dot(c,vec3(.3,.5,.2)); c *= .46*lum/(lum+.030)/(1.+5.*lum); o = vec4(max(c,0.),1.);
}`);
  }
  update(r: THREE.WebGLRenderer): void { this.pass.draw(r, this.target); }
}

/** The stars of one tile, in every tile. */
export class TileStars {
  readonly mesh: THREE.Mesh; private g = quadGeo(1); private cp = new Copies();
  constructor(frame: Frame, sky: Uniforms, bend: string, order: number) {
    this.mesh = mesh(this.g, copyMat(frame, sky, this.cp, NOISE + bend + /* glsl */ `
in vec2 aV; out vec2 vP; out vec3 vC; uniform vec2 uPar; uniform float uTileK;
void main(){
  vec4 h = h41(float(gl_InstanceID)*1.37+3.), g = h41(float(gl_InstanceID)*2.11+71.); vec2 s = (h.xy-.5)*uTileV - uPar*(.15+g.x*g.x); s = nr(s); float mag = pow(h.z,9.); vec2 q = bend(s);
  float tw = .75+.25*sin(uTime*(.4+g.x*1.3)+g.y*40.), size = (1.5+3.4*mag)*uPx, cr = step(.985,h.z); vP = aV*(1.+cr*5.);
  vC = mix(mix(vec3(.45,1.,.85),vec3(.55,.62,1.),g.w),vec3(1.),g.z*.6)*(.05+.13*h.w+1.6*mag)*tw*uStars*uDim*uStarDim*uTileK; gl_Position = vec4(q/uSpan + vP*size/uHalf*.8, 0., 1.);
}`, /* glsl */ `
in vec2 vP; in vec3 vC; void main(){ float r2 = dot(vP,vP), c = exp(-r2*3.); c += .22*(exp(-abs(vP.y)*7.)*exp(-abs(vP.x)*.9)+exp(-abs(vP.x)*7.)*exp(-abs(vP.y)*.9))*step(1.5,1.5+r2); o = vec4(vC*c,0.); }`), order); this.mesh.visible = false;
  }
  place(on: boolean, x: number, y: number): void { this.mesh.visible = on; if (on) this.g.instanceCount = 300 * this.cp.cover(-x / 2, -y / 2, x / 2, y / 2, 0.3); }
}

/** Your line and you, once per tile, small: what is seen in the copies behind the copies. */
export class Echo {
  readonly target: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private g = quadGeo(1); private gh = quadGeo(1); private cp = new Copies(); private ch = new Copies(); private cam = new THREE.Camera(); private black = new THREE.Color(0); private old = new THREE.Color();
  private u;
  constructor(frame: Frame, private strand: Strand, type: THREE.TextureDataType) {
    this.target = rt(480, 288, type); const T = this.target.texture; T.wrapS = T.wrapT = THREE.RepeatWrapping; T.generateMipmaps = true; T.minFilter = THREE.LinearMipmapLinearFilter;
    this.u = { uLine: { value: strand.tex }, uTileV: { value: new THREE.Vector2(12, 7.2) }, uMe: { value: new THREE.Vector4() }, uFade: { value: new THREE.Vector2(1, 1) } };
    const vs = (body: string) => `in vec2 aV; uniform sampler2D uLine; uniform vec2 uTileV; uniform vec4 uMe; uniform int uCopies; uniform vec2 uAt_[25]; out vec2 vP; flat out vec4 vS; out vec3 vC; void main(){ int id = gl_InstanceID/uCopies; vec2 off = uAt_[gl_InstanceID-id*uCopies]; ${body} gl_Position = vec4((vP+off)/uTileV*2.,0.,1.); }`;
    const m = sceneMat(frame, { ...this.u, ...this.cp.u }, vs(/* glsl */ `int i = id*4, last = textureSize(uLine,0).x-1; vec4 a = texelFetch(uLine,ivec2(min(i,last),0),0), b = texelFetch(uLine,ivec2(min(i+4,last),0),0); vec2 d = b.xy-a.xy; float l = length(d); vec2 t = l > 1e-6 ? d/l : vec2(1.,0.); vP = (aV.x < 0. ? a.xy-t*.22 : b.xy+t*.22)+vec2(-t.y,t.x)*aV.y*.22; vS = vec4(a.xy,b.xy); vC = mix(texelFetch(uLine,ivec2(min(i,last),1),0).rgb, vec3(1.,.9,.75), .35);`), /* glsl */ `
in vec2 vP; flat in vec4 vS; in vec3 vC; uniform vec2 uFade; void main(){ vec2 d = vS.zw-vS.xy, q = vP-vS.xy; float x = length(q-d*clamp(dot(q,d)/max(dot(d,d),1e-12),0.,1.)); o = vec4(vC*(exp(-sq(x/.030))*.42+exp(-x/.07)*.08)*smoothstep(.22,.12,x)*uFade.x, 0.); }`); m.blendEquation = THREE.MaxEquation;
    const h = sceneMat(frame, { ...this.u, ...this.ch.u }, vs('vP = uMe.xy+aV*.8; vS = vec4(uMe.xy,0.,0.); vC = vec3(1.,.90,.74);'), `in vec2 vP; flat in vec4 vS; in vec3 vC; uniform vec2 uFade; void main(){ float r = length(vP-vS.xy); o = vec4(vC*(3.2*exp(-r*r/.014)+.55*exp(-r*r/.06)+.16*exp(-r*5.)*smoothstep(.8,.4,r))*uFade.y,0.); }`);
    this.scene.matrixWorldAutoUpdate = false; this.scene.add(mesh(this.g, m, 0), mesh(this.gh, h, 1));
  }
  /** the longer your line, the less of it back there: a long one would only be a tangle */
  draw(gl: THREE.WebGLRenderer, x: number, y: number, len: number): void {
    const f = 1 - Math.min(Math.max((len - 8) / 16, 0), 1); this.u.uFade.value.set(f * f, 0.12 + 0.88 * f);
    const n = this.strand.n, b = this.strand.box, X = TILE.x / 2, Y = TILE.y / 2; this.u.uTileV.value.set(TILE.x, TILE.y); this.u.uMe.value.set(x, y, 0, 0); this.scene.children[0]!.visible = n > 2; this.g.instanceCount = Math.max(1, Math.ceil((n - 1) / 4)) * this.cp.cover(b[0]!, b[1]!, b[2]!, b[3]!, 0.3, X, Y); this.gh.instanceCount = this.ch.cover(x, y, x, y, 0.8, X, Y);
    gl.getClearColor(this.old); const oa = gl.getClearAlpha(); gl.setClearColor(this.black, 0); gl.setRenderTarget(this.target); gl.clear(true, false, false); gl.render(this.scene, this.cam); gl.setClearColor(this.old, oa);
  }
}

const SEGS = 64;
/** You met yourself: the line lies once round the world and is one thread without an end. Light leaves it on both sides and meets, in the middle, the light of the next one. */
export class Round {
  readonly mesh: THREE.Mesh; private field: THREE.WebGLRenderTarget; private pass: Pass; private due = false; readonly u;
  constructor(frame: Frame, sky: Uniforms, private strand: Strand, order: number, type: THREE.TextureDataType) {
    this.field = rt(600, 360, type); this.field.texture.wrapS = this.field.texture.wrapT = THREE.RepeatWrapping; const pts = { value: Array.from({ length: SEGS + 1 }, () => new THREE.Vector3()) };
    // how far every place of the world is from the thread, and which part of the thread is nearest: measured once
    this.pass = new Pass({ uP: pts, uTileV: sky.uTileV! }, /* glsl */ `
uniform vec3 uP[${SEGS + 1}]; uniform vec2 uTileV;
void main(){ vec2 p = (uv-.5)*uTileV; float best = 1e9, at = 0.; for (int i = 0; i < ${SEGS}; i++){ vec2 a = uP[i].xy, d = uP[i+1].xy-a, q = p-a-d*.5; q -= uTileV*floor(q/uTileV+.5); q += d*.5; float h = clamp(dot(q,d)/max(dot(d,d),1e-9),0.,1.), x = length(q-d*h); if (x < best) { best = x; at = mix(uP[i].z,uP[i+1].z,h); } } o = vec4(best, cos(at*TAU), sin(at*TAU), 1.); }`);
    this.u = { uP: pts, uField: { value: this.field.texture }, uTileV: sky.uTileV!, uSpan: sky.uSpan!, uAge: { value: 9 }, uLen: { value: 1 }, uGain: { value: 1 } };
    this.mesh = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `in vec2 aV; out vec2 q; uniform vec2 uSpan; void main(){ q = aV*uSpan; gl_Position = vec4(aV,0.,1.); }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 q; uniform sampler2D uField; uniform vec2 uTileV; uniform float uAge, uLen, uGain;
void main(){
  vec4 F = texture(uField, q/uTileV+.5); float x = F.r, u = atan(F.b,F.g)/TAU, T = uAge, px = uUnit/uPx, far = abs(u)*uLen, t = T-far/34.;                 // it catches from where you met, both ways
  if (t < 0.) discard; float lit = smoothstep(0.,.07,t), hot = exp(-t*2.2)*lit, gone = smoothstep(2.4,1.1,T), fr = exp(-t*1.25)*smoothstep(2.4,1.3,T), e = 1.-exp(-t*1.5); vec3 warm = vec3(1.,.90,.70); float ph = u-T*.22;
  float fT = exp(-T*1.25)*smoothstep(2.4,1.3,T)*smoothstep(.10,.18,T);
  #define IR(k) (.5+.5*cos(TAU*(k+vec3(0.,.33,.67))))
  float w = max(.024+.050*hot, px*.9); vec3 C = mix(warm,IR(ph),.22)*exp(-sq(x/w))*(3.6+11.*hot)*gone*lit + mix(warm,IR(ph),.5)*(exp(-x/(.08+.22*hot))*1.5+exp(-x/.6)*.42*hot)*gone*lit;
  float eT = 1.-exp(-max(T-.10,0.)*1.5), R = 4.3*eT, b = .030+.10*eT, hq = q.x/uTileV.x*2.+q.y/uTileV.y-T*.22, rag = .75+.5*vnoise(q*1.7+T); vec3 sp = vec3(exp(-sq((x-R-b*.9)/b)), exp(-sq((x-R)/b)), exp(-sq((x-R+b*.9)/b)));          // a front of white light, its edges parted into colours
  C += mix(sp.bgr, vec3(sp.g), .25)*1.9*fT*rag + mix(IR(hq),vec3(.6,.5,1.),.4)*exp(-max(R-x,0.)*1.6)*step(x,R)*.17*fT;
  float R2 = 4.3*(1.-exp(-max(T-.34,0.)*1.3)); C += mix(IR(hq+.5),warm,.5)*exp(-sq((x-R2)/(.03+.06*eT)))*.45*fT*smoothstep(.34,.5,T);
  o = vec4(C*uGain, .55*hot*exp(-x*1.2)*uGain);
}`), order); this.mesh.visible = false;
  }
  start(): void { const P = this.u.uP.value, s = this.strand, L = Math.max(s.len, 0.1), q = { x: 0, y: 0 }; for (let i = 0; i <= SEGS; i++) { s.point((L * i) / SEGS, q); P[i]!.set(q.x, q.y, i / SEGS); } this.u.uAge.value = 0; this.u.uLen.value = L; this.due = true; }
  update(gl: THREE.WebGLRenderer, dt: number, gain: number): void { const T = (this.u.uAge.value += dt); this.u.uGain.value = gain; this.mesh.visible = T < 2.4 && gain > 0.01; if (this.mesh.visible && this.due) { this.due = false; this.pass.draw(gl, this.field); } }
}
