import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { Pass, mesh, quadGeo, rt, sceneMat, type Frame } from '../../render/util';
import type { Vec } from '../types';
import { RINGNOISE, type RGB } from './batch';
import type { Strand } from './Filament';
import { Copies, NEAR, TILE, copyMat } from './tile';

export const ROWS = 8; const PTS = 96, SUB = 3, N = PTS * SUB;
/** What a loop looks like at this moment. */
export interface LoopLook { x: number; y: number; ext: number; /** 1 … 0 how far it has fallen in */ size: number; turn: number; round: number; r: number; k: number; age: number; c: RGB; /** how many it takes */ n: number; show: number; line: number; out: number; ghost: number; seed: number }

const AT = /* glsl */ `
uniform sampler2D uLoop; uniform vec4 uL[${ROWS}], uM[${ROWS}];      // L: centre, size, turn   M: roundness, radius
vec2 loopAt(int row, int i){ vec2 d = texelFetch(uLoop, ivec2(i%${N}, row), 0).xy - uL[row].xy; float l = length(d)+1e-5; d *= mix(1., uM[row].y/l, uM[row].x)*uL[row].z; float a = uL[row].w*(1.+.35*(1.-min(l/uM[row].y,1.6))), c = cos(a), s = sin(a); return uL[row].xy + vec2(c*d.x-s*d.y, s*d.x+c*d.y); }
`;

/** Closed loops of any shape: their outline, the place inside them, and the tint of what a click would take. */
export class Loops {
  /** what somebody else is about to close */ readonly theirs: THREE.Mesh; private rivalFans: THREE.Mesh[]; private rivalGeo: THREE.InstancedBufferGeometry[]; readonly uTheirs = { uS: [{ value: 0 }, { value: 0 }], uCold: { value: new THREE.Vector3(0.5, 0.6, 1) }, uTell: { value: new THREE.Vector4() } };
  readonly outline: THREE.Mesh; readonly well: THREE.Mesh; readonly area: THREE.Mesh; readonly ever: THREE.Mesh;
  private data = new Float32Array(N * ROWS * 4); private tex: THREE.DataTexture; private gOut = quadGeo(1); private gWell = quadGeo(1); private fan: THREE.InstancedBufferGeometry; private mask: THREE.WebGLRenderTarget; private soft: THREE.WebGLRenderTarget; private soft2: THREE.WebGLRenderTarget; private pBlur: Pass; private maskScene = new THREE.Scene(); private chordFan: THREE.Mesh; private gChord: THREE.InstancedBufferGeometry;
  private cp = new Copies(); private cpLine = new Copies(); private clear = new THREE.Color(0); private old = new THREE.Color();
  readonly u;
  constructor(frame: Frame, strand: Strand, rivals: readonly Strand[], type: THREE.TextureDataType, order: { area: number; well: number; line: number }) {
    this.tex = new THREE.DataTexture(this.data, N, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true;
    this.mask = rt(4, 4, type); this.mask.samples = 4; this.soft = rt(4, 4, type); this.soft2 = rt(4, 4, type);
    const v4 = () => ({ value: Array.from({ length: ROWS }, () => new THREE.Vector4()) });
    this.u = { uLoop: { value: this.tex }, uLine: { value: strand.tex }, uL: v4(), uM: v4(), uA: v4(), uB: v4(), uC: v4(), uMask: { value: this.mask.texture }, uSoft: { value: this.soft.texture }, uChord: { value: new THREE.Vector4() }, uHue: { value: new THREE.Vector3(1, 1, 1) }, /** mirror: the same on the other side */ uTwin: { value: 0 } };
    // winding numbers: every triangle of a fan counts +1 or -1, what is left is the inside, whatever the shape
    this.fan = new THREE.InstancedBufferGeometry(); this.fan.setAttribute('aV', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 2, 0]), 2)); this.fan.setIndex([0, 1, 2]); this.fan.instanceCount = N * ROWS; this.gChord = this.fan.clone() as THREE.InstancedBufferGeometry;
    const add = (m: THREE.RawShaderMaterial) => { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; return m; };
    const loops = mesh(this.fan, add(copyMat(frame, this.u, this.cp, AT + /* glsl */ `
in vec2 aV; flat out vec3 vK; uniform vec4 uA[${ROWS}];
void main(){ int row = gl_InstanceID/${N}, i = gl_InstanceID%${N}; vec4 A = uA[row]; if (A.w <= .001) { gl_Position = vec4(2.,2.,2.,1.); return; } vec2 p = aV.x < .5 ? uL[row].xy : loopAt(row, aV.x < 1.5 ? i : i+1); vK = A.z > .5 ? vec3(0.,0.,A.w) : vec3(0.,A.w,0.); gl_Position = uVP*vec4(p,0.,1.); gl_Position.z = 0.; }`, /* glsl */ `flat in vec3 vK; void main(){ o = vec4(vK*(gl_FrontFacing ? 1. : -1.), 0.); }`)), 1);
    this.chordFan = mesh(this.gChord, add(copyMat(frame, this.u, this.cpLine, /* glsl */ `
in vec2 aV; uniform sampler2D uLine; uniform float uTwin; void main(){ int i = gl_InstanceID; bool other = uTwin > .5 && i%2 == 1; i = uTwin > .5 ? (i/2)*2 : i*2; vec2 p = texelFetch(uLine, ivec2(aV.x < .5 ? 0 : aV.x < 1.5 ? i : i+2, 0), 0).xy; gl_Position = uVP*vec4(other ? -p : p,0.,1.); gl_Position.z = 0.; }`, /* glsl */ `void main(){ o = vec4(gl_FrontFacing ? 1. : -1., 0., 0., 0.); }`)), 0);
    this.rivalGeo = rivals.map(() => this.fan.clone() as THREE.InstancedBufferGeometry); this.rivalFans = rivals.map((st, i) => mesh(this.rivalGeo[i]!, add(sceneMat(frame, { uLine: { value: st.tex }, uS: this.uTheirs.uS[i]! }, /* glsl */ `
in vec2 aV; uniform sampler2D uLine; void main(){ int i = gl_InstanceID*2; vec2 p = texelFetch(uLine, ivec2(aV.x < .5 ? 0 : aV.x < 1.5 ? i : i+2, 0), 0).xy; gl_Position = uVP*vec4(p,0.,1.); gl_Position.z = 0.; }`, /* glsl */ `uniform float uS; void main(){ o = vec4(0., 0., 0., gl_FrontFacing ? uS : -uS); }`)), 0));
    this.maskScene.matrixWorldAutoUpdate = false; this.maskScene.add(loops, this.chordFan, ...this.rivalFans);
    this.pBlur = new Pass({ uT: { value: null }, uD: { value: new THREE.Vector2() }, uAbs: { value: 0 } }, /* glsl */ `
uniform sampler2D uT; uniform vec2 uD; uniform float uAbs; vec4 s(float k){ vec4 c = texture(uT, uv+uD*k); return uAbs > .5 ? min(abs(c),vec4(1.)) : c; }
void main(){ o = s(0.)*.1964 + (s(1.41)+s(-1.41))*.2969 + (s(3.29)+s(-3.29))*.0945 + (s(5.18)+s(-5.18))*.0104; }`);

    const full = /* glsl */ `in vec2 aV; out vec2 uv; out vec2 vP; void main(){ uv = aV*.5+.5; vP = vec2(0.); gl_Position = vec4(aV,0.,1.); }`;
    // the light a line throws into the place it goes round
    this.area = mesh(quadGeo(1), sceneMat(frame, this.u, full, /* glsl */ `
in vec2 uv; uniform sampler2D uMask, uSoft; uniform vec4 uChord; uniform vec3 uHue;    // chord: strength, warmth, inside out, richness
void main(){
  float m = min(abs(texture(uMask,uv).r),1.), b = texture(uSoft,uv).r; float e = 1.-b; float in_ = m*(.045 + 2.1*e*e + .35*e), out_ = (1.-m)*(b*b*3.4+b*.6); float a = mix(in_, out_, uChord.z)*uChord.x;
  vec3 cool = mix(vec3(.30,.44,.80), uHue, .35)*.034, gold = vec3(1.,.60,.20)*(.13+.13*uChord.w); o = vec4(mix(cool, gold, uChord.y)*a, 0.);
}`), order.area);

    // the cold which rises where somebody else is about to close; alpha: it also takes the light away
    this.theirs = mesh(quadGeo(1), sceneMat(frame, { ...this.u, uCold: this.uTheirs.uCold, uTell: this.uTheirs.uTell }, full, NOISE + /* glsl */ `
in vec2 uv; uniform sampler2D uMask, uSoft; uniform vec3 uCold; uniform vec4 uTell;           // tell, phase of its pulse, round you
void main(){
  float m = min(abs(texture(uMask,uv).a),1.); if (m < .003) discard; float b = texture(uSoft,uv).a, e = clamp(1.-b/max(m,.01),0.,1.); vec2 p = (uv*2.-1.)*uHalf/uPx*uUnit; float n = fbm(p*1.1+vec2(uTime*.10,-uTime*.07), 3), fr = 1.-abs(2.*fbm(p*2.3+n*2.2+9.,3)-1.); float pulse = .80+.20*sin(uTell.y)*uTell.z;
  vec3 C = uCold*(.022+.040*n+.075*pow(fr,9.)+.42*e*e+.07*e)*pulse; o = vec4(C*m*1.35, m*(.34+.40*uTell.x));
}`), order.area + 0.5); this.theirs.visible = false;

    this.well = mesh(this.gWell, copyMat(frame, this.u, this.cp, AT + /* glsl */ `
in vec2 aV; out vec2 p; flat out vec4 vB, vC, vA; flat out vec4 vG; uniform vec4 uA[${ROWS}], uB[${ROWS}], uC[${ROWS}];
void main(){ int row = gl_InstanceID; vA = uA[row]; vB = uB[row]; vC = uC[row]; vG = vec4(uL[row].z, uM[row].y, vA.y, 0.); if (vC.x*vA.x <= .002 || vA.z > .5) { gl_Position = vec4(2.,2.,2.,1.); return; } p = aV*vA.y*1.1; gl_Position = uVP*vec4(uL[row].xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC, vG; uniform sampler2D uMask, uSoft; uniform float uTwin;       // A: well 0..1, extent, out, mask   B: hue, n   C: show, k, age, seed   G: size, radius, extent
void main(){
  vec2 uv = gl_FragCoord.xy/(2.*uHalf); float m = clamp(abs(texture(uMask,uv).g),0.,1.), b = clamp(texture(uSoft,uv).g,0.,1.); float r = length(p), k = vC.y, t = vC.z, size = vG.x, R0 = vG.y; if (uTwin > .5) m *= smoothstep(vG.z*1.08, vG.z, r); /* not into the loop on the other side */ float q = r/max(R0*size,.02);
  float near = exp(-r*r/(.02+.05*R0*R0*size)); if (m+near < .004) discard; vec3 hue = vB.rgb; float n = clamp(vB.w/8.,0.,1.), a = atan(p.y,p.x)/TAU, lr = log(q+.03);
  // what was in there goes down in threads; the fewer, the finer
  float tw = a + (.34+.20*k)*lr + t*.55; float s1 = wn(tw*34., lr*1.6 + t*5.2 + vC.w, 34.), s2 = wn(tw*13., lr*1.0 + t*3.4 + vC.w + 9., 13.);
  float deep = exp(-q*2.2); float body = (pow(s1,5.)*2.4 + pow(s2,4.)*1.0)*(.16 + 1.15*deep)*smoothstep(0.,.18,k)*(.50+.9*n+.7*k)*m;
  float rim = m*pow(1.-b,1.3); float core = exp(-r*r/(.0022+.014*k*(.35+n)))*(.6+4.*k*(.5+n)) + exp(-r/(.05+.10*k*(.6+n)))*(.25+.8*n)*k;
  vec3 C = mix(hue, vec3(1.,.95,.88), smoothstep(.55,.0,q)*.75)*body + mix(hue, vec3(1.,.95,.9), .65)*core + hue*rim*(.26+.5*n)*(1.-.5*k);
  float dark = m*mix(.34,.86,n)*smoothstep(0.,.12,k)*(.65+.35*b); o = vec4(C*vA.x, dark*vA.x)*vC.x;
}`), order.well);

    // turned inside out: what was round the loop is now in it
    this.ever = mesh(quadGeo(1), sceneMat(frame, { ...this.u, ...TILE.u, uE: { value: new THREE.Vector4() }, uF: { value: new THREE.Vector4() } }, /* glsl */ `
in vec2 aV; out vec2 uv; void main(){ uv = aV*.5+.5; gl_Position = vec4(aV,0.,1.); }`, NOISE + RINGNOISE + NEAR + /* glsl */ `
in vec2 uv; uniform vec3 uHue; uniform sampler2D uMask, uSoft; uniform vec4 uE, uF;              // E: centre, radius, progress   F: strength, seed, age
void main(){
  vec2 p = nr(((uv*2.-1.)*uHalf/uPx*uUnit) - uE.xy); float m = clamp(abs(texture(uMask,uv).b),0.,1.), b = clamp(texture(uSoft,uv).b,0.,1.), r = length(p), size = uF.w, R = uE.z, k = uE.w, t = uF.z, S = uF.x; float a = atan(p.y,p.x)/TAU, lr = log(r/R+.02);
  // hair-fine threads from the ends of the world, all of them down into the loop
  float tw = a + .24*lr + t*.10; float s1 = wn(tw*260., lr*1.1 + t*3.8 + uF.y, 260.), s2 = wn(tw*96., lr*.8 + t*2.8 + uF.y, 96.), s3 = wn(tw*19., lr*.6 + t*1.5 + uF.y, 19.);
  float mass = .25+1.1*s3*s3; float fall = (pow(s1,9.)*5.0 + pow(s2,8.)*2.6)*mass + .05*s3*s3*s3; float near = exp(-max(r-R,0.)*.42); vec3 gold = vec3(1.,.66,.28), deep = mix(uHue, vec3(.30,.22,1.), .40); deep = deep*deep*1.6; vec3 thr = mix(deep, mix(gold,vec3(1.,.95,.88),near*.7), clamp(near*1.1+.25*s2,0.,1.));
  float fr = smoothstep(0.,.72,k), front = mix(13., R*size, fr*fr*(1.6-.6*fr)); float w = .011+.0036*front, x = r-front; vec3 wave = vec3(exp(-sq((x-w*.8)/w)), exp(-sq(x/w)), exp(-sq((x+w*.8)/w)));
  float out_ = 1.-m; thr = mix(thr, .5+.5*cos(TAU*(a+.55+vec3(0.,.33,.67))), .30*(1.-near)); vec3 C = thr*fall*(.13+1.45*near*near)*smoothstep(0.,.10,k)*out_*(.35+1.5*k) + mix(vec3(1.),gold,.35)*wave*(.85+1.1*k)*out_*smoothstep(1.,.8,fr);
  C += deep*exp(-max(x,0.)*1.4)*step(0.,x)*.10*out_*smoothstep(1.,.8,fr);
  C += gold*(b*b*1.5+b*.25)*out_*(.35+1.1*k) + mix(deep,vec3(1.,.95,.9),.5)*m*(1.-b)*(.20+.9*k*k);
  float dark = out_*smoothstep(0.,.25,k)*(.30+.62*smoothstep(front*.9,front*1.6,r)*k + .25*k); o = vec4(C, min(dark,.96))*S;
}`), order.well + 1); this.ever.visible = false;

    // the outline itself
    this.gOut.instanceCount = N * ROWS;
    const ol = copyMat(frame, this.u, this.cp, AT + /* glsl */ `
in vec2 aV; out vec2 vP; flat out vec4 vS; flat out vec4 vB, vC; flat out float vU; uniform vec4 uA[${ROWS}], uB[${ROWS}], uC[${ROWS}];
void main(){
  int row = gl_InstanceID/${N}, i = gl_InstanceID%${N}; vB = uB[row]; vC = uC[row]; vC.w = uM[row].w; vU = float(i)/${N}.; float on = vC.x*uM[row].z; if (on <= .003) { gl_Position = vec4(2.,2.,2.,1.); return; } vC.x = on;
  vec2 a = loopAt(row,i), b = loopAt(row,i+1), d = b-a; float l = length(d), e = .22+.10*min(vB.w/8.,1.); vec2 t = l > 1e-6 ? d/l : vec2(1.,0.); vP = (aV.x < 0. ? a-t*e : b+t*e) + vec2(-t.y,t.x)*aV.y*e; vS = vec4(a,b); gl_Position = uVP*vec4(vP,0.,1.); gl_Position.z = 0.;
}`, NOISE + RINGNOISE + /* glsl */ `
in vec2 vP; flat in vec4 vS, vB, vC; flat in float vU;
void main(){
  vec2 d = vS.zw-vS.xy, q = vP-vS.xy; float h = clamp(dot(q,d)/max(dot(d,d),1e-12),0.,1.), x = length(q-d*h), px = uUnit/uPx, k = vC.y, n = clamp(vB.w/8.,0.,1.), ghost = vC.w;
  float w0 = mix(.017+.012*n, .009, ghost), w = max(w0,px*.62), dim = min(w0/w,1.); float flash = exp(-vC.z*11.); float fl = .55+.9*pow(wn(vU*22.+uTime*1.4, uTime*3., 22.),2.); vec3 hue = mix(vB.rgb, vec3(.45,.66,1.), ghost*.55);
  vec3 C = mix(hue, vec3(1.,.96,.9), .45+.55*flash)*exp(-sq(x/w))*(1.7 + (4.5+4.*n)*flash + 1.6*k)*dim*mix(1.,.5,ghost) + hue*(exp(-x/.035)*.8 + exp(-x/.10)*.16)*fl*(.55+1.8*flash+.8*k)*mix(1.,.45,ghost)*smoothstep(.32,.10,x);
  o = vec4(C*vC.x, 0.);
}`); ol.blendEquation = THREE.MaxEquation; this.outline = mesh(this.gOut, ol, order.line);
  }
  /** a new loop, points in order; it is smoothed once */
  put(row: number, poly: readonly Vec[]): void {
    const m = Math.min(poly.length, PTS); if (m < 3) return; const at = (i: number) => poly[(Math.floor((((i % m) + m) % m) * poly.length / m))]!;
    for (let j = 0; j < N; j++) { const s = (j / N) * m, i = Math.floor(s), f = s - i, g = 1 - f, A = at(i - 1), B = at(i), C = at(i + 1), D = at(i + 2), a = (g * g * g) / 6, b = (3 * f * f * f - 6 * f * f + 4) / 6, c = (-3 * f * f * f + 3 * f * f + 3 * f + 1) / 6, d = (f * f * f) / 6, o = (row * N + j) * 4; this.data[o] = a * A.x + b * B.x + c * C.x + d * D.x; this.data[o + 1] = a * A.y + b * B.y + c * C.y + d * D.y; }
    this.tex.needsUpdate = true;
  }
  set(row: number, l: LoopLook): void {
    const u = this.u; u.uL.value[row]!.set(l.x, l.y, l.size, l.turn); u.uM.value[row]!.set(l.round, l.r, l.line, l.ghost); u.uA.value[row]!.set(l.n > 0 ? 1 : 0, l.ext, l.out, l.n > 0 || u.uTwin.value < 0.5 ? l.show : 0); u.uB.value[row]!.set(l.c[0], l.c[1], l.c[2], l.n); u.uC.value[row]!.set(l.show, l.k, l.age, l.seed);
  }
  drop(row: number): void { this.u.uC.value[row]!.x = 0; this.u.uA.value[row]!.set(0, 0, 0, 0); }
  finish(rows: number, strand: Strand, chord: boolean): void {
    let k = 1, kl = 1; if (TILE.on) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < rows; i++) { if (this.u.uC.value[i]!.x <= 0) continue; const l = this.u.uL.value[i]!, e = this.u.uA.value[i]!.y; x0 = Math.min(x0, l.x - e); y0 = Math.min(y0, l.y - e); x1 = Math.max(x1, l.x + e); y1 = Math.max(y1, l.y + e); } if (x1 >= x0) k = this.cp.cover(x0, y0, x1, y1, 0.4); else this.cp.cover(0, 0, 0, 0); const b = strand.box; kl = this.cpLine.cover(b[0]!, b[1]!, b[2]!, b[3]!); } else { this.cp.cover(0, 0, 0, 0); this.cpLine.cover(0, 0, 0, 0); }
    this.outline.visible = this.well.visible = rows > 0; this.gOut.instanceCount = Math.max(1, rows * N) * k; this.gWell.instanceCount = Math.max(1, rows) * k; this.fan.instanceCount = Math.max(1, rows * N) * k; this.maskScene.children[0]!.visible = rows > 0;
    this.chordFan.visible = this.area.visible = chord && strand.n > 6; this.gChord.instanceCount = Math.max(1, (strand.n - 1) >> 1) * kl * (this.u.uTwin.value > 0.5 ? 2 : 1);
  }
  /** the area of the i-th other line, s 0..1 */
  rival(i: number, strand: Strand, s: number): void { this.uTheirs.uS[i]!.value = s; this.rivalFans[i]!.visible = s > 0.003 && strand.n > 6; this.rivalGeo[i]!.instanceCount = Math.max(1, (strand.n - 1) >> 1); this.theirs.visible = this.rivalFans.some((f) => f.visible); }
  get needed(): boolean { return this.chordFan.visible || this.outline.visible || this.theirs.visible; }
  draw(gl: THREE.WebGLRenderer, cam: THREE.Camera): void {
    if (!this.needed) return; gl.getClearColor(this.old); const oa = gl.getClearAlpha(); gl.setClearColor(this.clear, 0); gl.setRenderTarget(this.mask); gl.clear(true, false, false); gl.render(this.maskScene, cam); gl.setClearColor(this.old, oa);
    const B = this.pBlur.u, w = this.soft.width, h = this.soft.height, go = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number, abs: number) => { B.uT!.value = from.texture; B.uAbs!.value = abs; B.uD!.value.set(x / w, y / h); this.pBlur.draw(gl, to); };
    go(this.mask, this.soft2, 1, 0, 1); go(this.soft2, this.soft, 0, 1, 0); go(this.soft, this.soft2, 2.3, 0, 0); go(this.soft2, this.soft, 0, 2.3, 0);
  }
  resize(w: number, h: number): void { this.mask.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); const k = 150 / h; this.soft.setSize(Math.ceil(w * k), 150); this.soft2.setSize(Math.ceil(w * k), 150); }
}
