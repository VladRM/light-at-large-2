import * as THREE from 'three';
import type { GameEvent, Seed, SeedView, Vec, View } from '../core/types';
import { COLORS, NOISE } from './glsl';
import { mesh, quadGeo, sceneMat, type Frame } from './util';

const STARS = 256, SHADES = 32, CUTS = 32, SPARKS = 2048, STREAKS = 24;
/** how many shades bend the stars behind them */
export const BENDS = 10;
type RGB = [number, number, number];

const LN = /* glsl */ `float ln(float d, float w){ float x = d/w; return exp(-x*x); }\n`;
/** The body of a shade: x points where it is going. Returns light (rgb) and cover (a). `e` is the signed distance to its torn edge. */
const SHADE = /* glsl */ `
vec4 shade(vec2 p, float id, float t, float go, float px, out float e){
  float behind = smoothstep(.10, -1.1, p.x)*go; vec2 q = p; q.x *= mix(1., .48, behind); q.y *= 1. + .75*behind; q.y += .10*sin(p.x*4.5 + t*3.1 + id)*behind;
  float r = length(q); vec2 u = q/max(r, 1e-3);
  float n = vnoise(u*1.7 + vec2(id*7.3, t*.55)), m = vnoise(u*5.5 + vec2(t*.8, id*3.1));
  float K = .27 + .13*n + .07*m*m; e = r - K; float x = max(e, 0.);
  // smoke, drawn out behind it
  vec2 s = vec2(p.x*2.6 + t*1.5*go, p.y*6.) + id*11.; s += 1.3*vnoise(s*.6 + t*.3); float f = vnoise(s)*.6 + vnoise(s*2.3 + 4.)*.4;
  float smoke = smoothstep(.34, .80, f)*exp(-x*(4.6 - 1.9*behind))*smoothstep(1.45, .8, length(p));
  float cu = x*4.2 + .5*sin(t*.6 + id), cc = cos(cu), ss = sin(cu); vec2 w = vec2(cc*u.x+ss*u.y, -ss*u.x+cc*u.y);      // wisps curl off it
  float hair = pow(vnoise(w*4.6 + vec2(id, -t*.5)), 2.6)*exp(-x*6.5)*(.4+.6*vnoise(w*11. + x*3. - t));
  float body = smoothstep(px, -px, e);
  vec3 ash = mix(vec3(.40,.56,.47), vec3(.47,.38,.60), .5 + .5*sin(atan(u.y,u.x) + t*.4 + id));    // a pallor, no colour of ours
  float lit = .35 + .65*pow(.5+.5*dot(u, normalize(vec2(.5,.8))), 2.);
  vec3 c = ash*(ln(e, px*.9)*(.16 + .62*lit*lit) + smoke*.15*step(0.,e) + hair*.42*step(0.,e));
  c += ash*body*.030*smoothstep(.50,.8,f)*(1. + e*2.);                                             // something moves inside
  return vec4(c, max(body*.985, smoke*.62));
}
`;

/** What the hands do: stars, the leap and its aim, shades and how they are cut. All from pools. */
export class Play {
  readonly group = new THREE.Group();
  readonly u = {
    uShow: { value: 1 }, uYou: { value: new THREE.Vector4() }, uAim: { value: new THREE.Vector4() }, uAim2: { value: new THREE.Vector4() }, uAimC: { value: new THREE.Vector3(1, 1, 1) },
  };
  /** x, y, strength: for the sky */
  readonly bends = Array.from({ length: BENDS }, () => new THREE.Vector4());
  private star: THREE.InstancedBufferGeometry; private shade: THREE.InstancedBufferGeometry; private cutG: THREE.InstancedBufferGeometry; private sparkG: THREE.InstancedBufferGeometry; private streakG: THREE.InstancedBufferGeometry;
  private sA: THREE.InstancedBufferAttribute; private sB: THREE.InstancedBufferAttribute; private dA: THREE.InstancedBufferAttribute; private dB: THREE.InstancedBufferAttribute;
  private cA: THREE.InstancedBufferAttribute; private cB: THREE.InstancedBufferAttribute; private pA: THREE.InstancedBufferAttribute; private pB: THREE.InstancedBufferAttribute; private pC: THREE.InstancedBufferAttribute;
  private kA: THREE.InstancedBufferAttribute; private kB: THREE.InstancedBufferAttribute; private kC: THREE.InstancedBufferAttribute;
  private aimMesh: THREE.Mesh; private nCut = 0; private nSpark = 0; private nStreak = 0; private aimKey = -1; private aimAge = 9; private aimOn = 0;
  private sSeed: (Seed | null)[] = new Array(STARS).fill(null); private sAge = new Float32Array(STARS); private sWait = new Float32Array(STARS);
  private dSeed: (Seed | null)[] = new Array(SHADES).fill(null); private dv = new Float32Array(SHADES * 6); // x, y, vx, vy, fade, -
  private layerAge = 99;

  constructor(private frame: Frame) {
    const at = (g: THREE.InstancedBufferGeometry, name: string, n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };

    // ---- stars. iA x, y, seconds alight (negative: not yet), phase   iB owner (-9 none), rungAge, rungBy, missedAge + rose*100
    this.star = quadGeo(0); this.sA = at(this.star, 'iA', STARS); this.sB = at(this.star, 'iB', STARS);
    this.group.add(mesh(this.star, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB; out vec2 p; flat out vec4 A, B; void main(){ A = iA; B = iB; float S = iB.y >= 0. ? .62 : .40; p = aV*S;
  gl_Position = iA.z < 0. || iB.y > .5 ? vec4(2.,2.,2.,1.) : uVP*vec4(iA.xy + p, 0., 1.); }`, COLORS + LN + /* glsl */ `
in vec2 p; flat in vec4 A, B; uniform float uShow; void main(){
  float px = max(uUnit, fwidth(p.x)*.72), r = length(p); bool rose = B.w > 50.; float miss = rose ? B.w - 100. : B.w;
  vec3 gold = rose ? vec3(1.,.30,.46) : vec3(1.,.66,.22); float I = 1.; bool own = B.x > -8.; vec3 c = vec3(0.);
  float breathe = .86 + .14*sin(uTime*2.3 + A.w*6.28);
  float born = exp(-A.z*9.);
  vec2 q = abs(p); float ray = .14*(1. + .8*born)*breathe;
  if (B.y < 0.){
    if (miss >= 0.) I = exp(-miss*5.);
    if (own){ vec3 h = hueCol(B.x); c = h*(ln(r, px*1.9)*.75 + exp(-r*r/.003)*.06); }
    else if (A.w >= 2.){                                      // a far star: hollow and cool until you can sling to it
      float go = A.w >= 6. ? 1. : 0.; vec3 far = mix(vec3(.66,.58,1.), vec3(1.,.86,.55), go); float dia = abs(q.x + q.y - .115)*.707;
      c = far*(ln(dia, px*(1.3 + go))*(.95 + 2.*go) + ln(r, px*1.7)*(.8 + 2.4*go) + exp(-r*r/.012)*(.10 + .35*go)) + far*born*exp(-r*r/.012);
    }
    else {
      float glint = ln(q.y, px*(.55 + 1.1*exp(-q.x/ray*2.)))*exp(-q.x/ray*2.1) + ln(q.x, px*(.55 + 1.1*exp(-q.y/ray*2.)))*exp(-q.y/ray*2.1);
      c = mix(gold, vec3(1.,.93,.78), .55)*(ln(r, px*2.9)*3.6) + gold*(glint*1.35 + exp(-r*r/.0052)*.26);
      c += gold*(born*(exp(-r*r/.012)*2.2 + ln(r - .36*(1.-exp(-A.z*8.)), px)*.7));
    }
  } else {                                                    // lit: a quick pop
    float t = B.y, mine = B.z < -1.5 ? 1. : .42; vec3 h = B.z < -1.5 ? gold : hueCol(B.z); float k = 1.-exp(-t*15.);
    c = mix(h, vec3(1.), .55)*exp(-r*r/(.004 + .02*k))*4.6*exp(-t*17.) + h*ln(r - .40*k, px*(1.5 - k*.7))*1.3*exp(-t*9.);
    float a = atan(p.y,p.x), w = abs(fract(a/TAU*8. + .5) - .5)/8.*TAU*r; c += h*ln(w, px*.8)*smoothstep(.10+.30*k, .16+.34*k, r)*smoothstep(.24+.36*k, .20+.34*k, r)*1.2*exp(-t*9.);
    c *= mine*smoothstep(.5, .3, t);
  }
  o = vec4(c*I*uShow, 0.); }`), 9));

    // ---- shades. iA x, y, dir   iB seed, fade, speed, -
    this.shade = quadGeo(0); this.dA = at(this.shade, 'iA', SHADES); this.dB = at(this.shade, 'iB', SHADES);
    this.group.add(mesh(this.shade, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB; out vec2 p; flat out vec4 B; void main(){ B = iB; p = aV*1.35 - vec2(.35,0.); vec2 d = iA.zw; gl_Position = uVP*vec4(iA.xy + d*p.x + vec2(-d.y,d.x)*p.y, 0., 1.); }`, NOISE + LN + SHADE + /* glsl */ `
in vec2 p; flat in vec4 B; uniform float uShow; void main(){ float e, px = max(uUnit, max(fwidth(p.x), fwidth(p.y))*.72); vec4 c = shade(p, B.x, uTime, B.z, px, e); o = c*B.y*uShow; }`), 8.5));

    // ---- the two halves. iA x, y, born, strength   iB direction of the cut, direction of the shade
    this.cutG = quadGeo(CUTS * 2); this.cA = at(this.cutG, 'iA', CUTS * 2); this.cB = at(this.cutG, 'iB', CUTS * 2); for (let i = 0; i < CUTS * 2; i++) this.cA.setZ(i, -99);
    this.group.add(mesh(this.cutG, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB; out vec2 p; flat out vec4 A, B; flat out float vS; void main(){ A = iA; B = iB; float t = uTime - iA.z; vS = float(gl_InstanceID % 2)*2. - 1.; p = aV*1.45;
  if (t < 0. || t > 1.05) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float k = 1.-exp(-t*4.2), a = vS*.55*k; vec2 n = vec2(-iB.y, iB.x)*vS; vec2 q = mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  gl_Position = uVP*vec4(iA.xy + q + n*(.05 + .62*k) + iB.xy*vS*.16*k, 0., 1.); }`, NOISE + LN + SHADE + /* glsl */ `
in vec2 p; flat in vec4 A, B; flat in float vS; uniform float uShow; void main(){
  float t = uTime - A.z, px = max(uUnit, max(fwidth(p.x), fwidth(p.y))*.72); float s = dot(p, vec2(-B.y,B.x))*vS; if (s < -px*3.) discard;
  vec2 d = B.zw; vec2 q = vec2(dot(p,d), dot(p,vec2(-d.y,d.x))); float e; vec4 c = shade(q, A.x*3.7, A.z, .7, px, e);
  float n = vnoise(p*9. + A.xy)*.6 + vnoise(p*23. + 7.)*.4, th = t*1.55 - .10 - s*.35; float keep = smoothstep(th - .03, th + .03, n);
  float in_ = smoothstep(.06, -.02, e); c *= keep*smoothstep(-px, px, s);
  vec3 gold = vec3(1.,.62,.20);
  c.rgb += gold*exp(-abs(n - th)*30.)*in_*1.9*smoothstep(1., .55, t);                               // it burns away in gold
  c.rgb += mix(gold, vec3(1.), .5)*(ln(s, px*2.)*4. + exp(-max(s,0.)*13.)*.5)*in_*exp(-t*9.)*smoothstep(.42,.2,t);        // the wound is light
  o = c*A.w*uShow; }`), 8.6));

    // ---- grains of light. iA x, y, vx, vy   iB born, life, size, pull   iC colour, wobble
    this.sparkG = quadGeo(SPARKS); this.pA = at(this.sparkG, 'iA', SPARKS); this.pB = at(this.sparkG, 'iB', SPARKS); this.pC = at(this.sparkG, 'iC', SPARKS); for (let i = 0; i < SPARKS; i++) this.pB.setX(i, -99);
    this.group.add(mesh(this.sparkG, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 q; out vec3 vC; uniform vec4 uYou;
vec2 at(float t){ float x = t/iB.y; vec2 P = iA.xy + iA.zw*(1.-exp(-t*3.4))/3.4 + vec2(sin(t*5.+iC.w), cos(t*4.3+iC.w*1.7))*.07*x; float k = x*x*(3.-2.*x); return mix(P, uYou.xy, k*k*iB.w); }
void main(){ float t = uTime - iB.x; q = aV*2.; vC = vec3(0.); if (t < 0. || t >= iB.y) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float x = t/iB.y; vec4 C = uVP*vec4(at(t),0.,1.), D = uVP*vec4(at(max(t-.022,0.)),0.,1.); vec2 c = C.xy/C.w*uHalf, d = c - D.xy/D.w*uHalf; float l = length(d); vec2 dir = l > .01 ? d/l : vec2(1.,0.);
  float w = max(iB.z*uPx*(1.-.45*x), .7), len = w + min(l*.5, 26.*uPx); vec2 off = dir*aV.x*(len*2.) + vec2(-dir.y,dir.x)*aV.y*w*2.;
  float tw = .72 + .28*sin(t*31. + iC.w*9.); vC = iC.rgb*smoothstep(0., .02, t)*mix(pow(1.-x, 1.3), 1.-.4*x, iB.w)*tw*sqrt(w/len);
  gl_Position = vec4((c - dir*(len-w) + off)/uHalf*C.w, 0., C.w); }`, /* glsl */ `in vec2 q; in vec3 vC; uniform float uShow; void main(){ o = vec4(vC*exp(-dot(q,q)*1.1)*uShow, 0.); }`), 12.5));

    // ---- the leap. iA from, to   iB born, strength, colour at the start   iC colour at the end, kind (1: the flash of a cut)
    this.streakG = quadGeo(STREAKS); this.kA = at(this.streakG, 'iA', STREAKS); this.kB = at(this.streakG, 'iB', STREAKS); this.kC = at(this.streakG, 'iC', STREAKS); for (let i = 0; i < STREAKS; i++) this.kB.setX(i, -99);
    this.group.add(mesh(this.streakG, sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vI; flat out vec3 c0, c1; void main(){ float t = uTime - iB.x; vec2 d = iA.zw - iA.xy; float L = max(length(d), 1e-3); d /= L; vI = vec4(t, iB.y, L, iC.w);
  c0 = mod(floor(iB.z/vec3(1.,64.,4096.)), 64.)/63.; c1 = iC.rgb; p = vec2(aV.x*.5+.5, aV.y*.5); p.x = p.x*(L + .4) - .2;
  gl_Position = t < 0. || t > .55 ? vec4(2.,2.,2.,1.) : uVP*vec4(iA.xy + d*p.x + vec2(-d.y,d.x)*p.y, 0., 1.); }`, LN + /* glsl */ `
in vec2 p; flat in vec4 vI; flat in vec3 c0, c1; uniform float uShow; void main(){
  float t = vI.x, L = vI.z, u = p.x/L, y = abs(p.y), px = max(uUnit, max(fwidth(p.x), fwidth(p.y))*.5); bool cut = vI.w > .5;
  float head = cut ? 1. : min(1., t/.115), tail = cut ? 0. : smoothstep(.11, .46, t)*.96; float on = smoothstep(tail - .02, tail + .22, u)*smoothstep(head + .01, head - .14*step(head, .999) - .01, u); if (cut) on = pow(max(sin(PI*clamp(u,0.,1.)), 0.), 1.5);
  float after = max(t - .09, 0.), dim = exp(-after*(cut ? 13. : 7.5));
  float w = px*(cut ? 2.2 : .8 + 1.5*u)*(.45 + .75*dim);
  float core = ln(y, w)*(3.4*dim + .3) + exp(-y/(.035 + .02*u))*.55*dim*dim;
  // the air parts on both sides
  float part = (.05 + .34*(1.-exp(-t*7.)))*pow(max(sin(PI*clamp(u*.94+.03, 0., 1.)), 0.), .7); float side = ln(y - part, px*.75)*.30*exp(-t*8.)*(cut ? 0. : 1.);
  vec3 c = mix(c0, c1, smoothstep(.1, .9, u)); c = c*(side + core*.75) + mix(c, vec3(1.), .7)*ln(y, w*.7)*2.6*dim*dim;
  o = vec4(c*on*vI.y*smoothstep(.55, .4, t)*uShow, 0.); }`), 12));

    // ---- aim: a clear bracket on the target, and a hair which leads there
    this.aimMesh = mesh(quadGeo(2), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; flat out float vK, vL; uniform vec4 uAim, uAim2, uYou; void main(){ vK = float(gl_InstanceID); vL = 1.;
  if (vK < .5) { p = aV*(uAim2.x*1.5 + .15); gl_Position = uVP*vec4(uAim.xy + p, 0., 1.); }
  else { vec2 d = uAim.xy - uYou.xy; float L = length(d); vL = L; d /= max(L, 1e-3); p = vec2((aV.x*.5+.5)*L, aV.y*.06); gl_Position = uVP*vec4(uYou.xy + d*p.x + vec2(-d.y,d.x)*p.y, 0., 1.); } }`, LN + /* glsl */ `
in vec2 p; flat in float vK, vL; uniform vec4 uAim, uAim2; uniform vec3 uAimC; uniform float uShow; void main(){
  float px = max(uUnit, max(fwidth(p.x), fwidth(p.y))*.72), c;
  if (vK < .5) { // x radius, y seconds since it settled here, z ready
    float R = uAim2.x*(1. + .42*exp(-uAim2.y*26.)), r = length(p), a = atan(p.y,p.x) + .7854, q = abs(fract(a/TAU*4.) - .5)*2.; // four short arcs, on the diagonals
    float arc = smoothstep(.52, .58, q); c = ln(r - R, px*1.25)*arc*1.5; c += ln(r - R - .035, px*.7)*arc*.35; c += smoothstep(R, R - .02, r)*.018;
    c *= mix(.34, 1., uAim2.z) + .8*exp(-uAim2.y*18.);
  } else { float R = uAim2.x; c = ln(p.y, px*.62)*smoothstep(.34, .75, p.x)*smoothstep(vL - R*1.02, vL - R*1.02 - .05, p.x)*mix(.10, .34, p.x/max(vL,.1))*mix(.4, 1., uAim2.z); }
  o = vec4(uAimC*c*uAim.w*uShow, 0.); }`), 13);
    this.group.add(this.aimMesh);
  }

  // ------------------------------------------------------------------ pools
  private t(): number { return this.frame.uTime.value; }
  streak(a: Vec, b: Vec, c0: RGB, c1: RGB, k: number, cut = false): void {
    const i = this.nStreak; this.nStreak = (i + 1) % STREAKS; const by = (x: number) => Math.min(63, Math.max(0, Math.round(x * 63)));
    this.kA.setXYZW(i, a.x, a.y, b.x, b.y); this.kB.setXYZW(i, this.t(), k, by(c0[0]) + 64 * by(c0[1]) + 4096 * by(c0[2]), 0); this.kC.setXYZW(i, c1[0], c1[1], c1[2], cut ? 1 : 0); this.kA.needsUpdate = this.kB.needsUpdate = this.kC.needsUpdate = true;
  }
  private spark(x: number, y: number, vx: number, vy: number, life: number, size: number, pull: number, c: RGB, g: number): void {
    const i = this.nSpark; this.nSpark = (i + 1) % SPARKS; this.pA.setXYZW(i, x, y, vx, vy); this.pB.setXYZW(i, this.t(), life, size, pull); this.pC.setXYZW(i, c[0] * g, c[1] * g, c[2] * g, Math.random() * 6.28);
    this.pA.needsUpdate = this.pB.needsUpdate = this.pC.needsUpdate = true;
  }
  burst(p: Vec, n: number, speed: number, c: RGB, gain = 1, pull = 0): void {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.25 + Math.random()); this.spark(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, 0.35 + Math.random() * 0.45, 1 + Math.random(), pull, c, gain); }
  }

  onEvent(e: GameEvent, view: View | null, hue: (h: number) => RGB): void {
    if (e.type === 'star') {
      const c: RGB = e.seed.rose ? [1, 0.3, 0.46] : [1, 0.68, 0.28];
      if (e.echo) this.burst(e.pos, 3, 1.4, hue(e.hue), 0.6);
      else { // one mote that you keep, and a little glitter
        const a = Math.random() * 6.283; this.spark(e.pos.x, e.pos.y, Math.cos(a) * 3.2, Math.sin(a) * 3.2, 0.46, 2.3, 1, c, 3.4); this.burst(e.pos, 5 + Math.min(e.chain, 12) / 2, 3.2, c, 1.5);
      }
    } else if (e.type === 'cut') this.cut(e.pos, e.echo, view);
    else if (e.type === 'layer') this.layerAge = 0;
    else if (e.type === 'chamber') { this.sSeed.fill(null); this.dSeed.fill(null); }
  }

  /** index of the thread nearest to the place where something was cut */
  nearest(p: Vec, view: View | null): number {
    let k = -1, m = 1e9; if (view) for (let i = 0; i < view.threads.length; i++) {
      const T = view.threads[i]!, a = view.lights[T.a]?.pos, b = view.lights[T.b]?.pos; if (!a || !b) continue;
      const x = b.x - a.x, y = b.y - a.y, h = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y + 1e-6))), d = Math.hypot(p.x - a.x - x * h, p.y - a.y - y * h); if (d < m) { m = d; k = i; }
    }
    return k;
  }
  private cut(p: Vec, echo: boolean, view: View | null): void {
    let x = 1, y = 0; const k = this.nearest(p, view); if (k >= 0) { const T = view!.threads[k]!, a = view!.lights[T.a]!.pos, b = view!.lights[T.b]!.pos, l = Math.hypot(b.x - a.x, b.y - a.y); if (l > 0.05) { x = (b.x - a.x) / l; y = (b.y - a.y) / l; } }
    let dx = 1, dy = 0, m = 1; for (let i = 0; i < SHADES; i++) if (this.dSeed[i]) { const d = Math.hypot(this.dv[i * 6]! - p.x, this.dv[i * 6 + 1]! - p.y); if (d < m) { m = d; const l = Math.hypot(this.dv[i * 6 + 2]!, this.dv[i * 6 + 3]!); if (l > 0.05) { dx = this.dv[i * 6 + 2]! / l; dy = this.dv[i * 6 + 3]! / l; } } }
    const c = this.nCut; this.nCut = (c + 1) % CUTS; for (let s = 0; s < 2; s++) { this.cA.setXYZW(c * 2 + s, p.x, p.y, this.t(), echo ? 0.55 : 1); this.cB.setXYZW(c * 2 + s, x, y, dx, dy); } this.cA.needsUpdate = this.cB.needsUpdate = true;
    const n = echo ? 14 : 52, gold: RGB = [1, 0.62, 0.2];
    this.streak({ x: p.x - x * 1.9, y: p.y - y * 1.9 }, { x: p.x + x * 1.9, y: p.y + y * 1.9 }, [1, 0.8, 0.45], [1, 0.8, 0.45], echo ? 0.4 : 1.2, true);
    for (let i = 0; i < n; i++) { // out of the wound to both sides, some of it comes home to you
      const s = i % 2 ? 1 : -1, along = (Math.random() - 0.5) * 2, v = 0.6 + 3.6 * Math.random() ** 2, home = !echo && Math.random() < 0.4;
      this.spark(p.x + x * along * 0.36, p.y + y * along * 0.36, -y * s * v + x * along * 1.7, x * s * v + y * along * 1.7, home ? 0.7 + Math.random() * 0.5 : 0.5 + Math.random() * 1.0, 0.9 + Math.random() * 1.2, home ? 1 : 0, gold, echo ? 0.8 : 1.9);
    }
  }

  // ------------------------------------------------------------------ frame
  update(view: View, dt: number, show: number): void {
    this.u.uShow.value = show; this.group.visible = show > 0.002; this.layerAge += dt;
    let n = 0, m = 0; const list: SeedView[] = view.seeds;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!, k = s.seed.kind;
      if (k === 'star' && n < STARS) {
        const on = s.approach >= 0 || s.rungBy !== null || s.missedAge >= 0;
        if (this.sSeed[n] !== s.seed) { this.sSeed[n] = s.seed; this.sAge[n] = 0; this.sWait[n] = Math.hypot(s.pos.x, s.pos.y) / 13; } // the wave which opens a layer lights them one after another
        if (on) this.sAge[n] = this.sAge[n]! + dt;
        const wait = this.sWait[n]!, own = s.owner ?? -9; const age = s.rungBy !== null ? 9 : on ? this.sAge[n]! - wait : -1;
        this.sA.setXYZW(n, s.pos.x, s.pos.y, age, (s.seed.id * 0.618) % 1 + (s.seed.span === 0 ? (s.open ? 6 : 2) : 0)); /* +2: far star, +4: in reach now */ this.sB.setXYZW(n, own, s.rungBy === null ? -1 : Math.max(0, s.rungAge), s.rungBy ?? -2, (s.missedAge >= 0 ? s.missedAge : -1) + (s.seed.rose ? 100 : 0)); n++;
      } else if (k === 'shade' && m < SHADES) {
        const o = m * 6, d = this.dv; const fresh = this.dSeed[m] !== s.seed; if (fresh) { this.dSeed[m] = s.seed; d[o + 2] = 0; d[o + 3] = 0; d[o + 4] = 0; }
        const x = s.pos.x, y = s.pos.y, jump = fresh || Math.hypot(x - d[o]!, y - d[o + 1]!) > 1; if (!jump && dt > 0) { const f = 1 - Math.exp(-dt * 7); d[o + 2] = d[o + 2]! + ((x - d[o]!) / dt - d[o + 2]!) * f; d[o + 3] = d[o + 3]! + ((y - d[o + 1]!) / dt - d[o + 3]!) * f; }
        d[o] = x; d[o + 1] = y; const gone = s.rungBy !== null || s.rungAge >= 0, on = s.approach >= 0 && s.missedAge < 0; d[o + 4] = gone ? 0 : Math.min(1, Math.max(0, d[o + 4]! + (on ? 2.2 : -2.5) * dt));
        const v = Math.hypot(d[o + 2]!, d[o + 3]!), dx = v > 0.03 ? d[o + 2]! / v : 1, dy = v > 0.03 ? d[o + 3]! / v : 0;
        this.dA.setXYZW(m, x, y, dx, dy); this.dB.setXYZW(m, (s.seed.id * 0.618) % 1 * 9, d[o + 4]!, Math.min(1, v / 1.1), 0); if (m < BENDS) this.bends[m]!.set(x, y, 0.20 * d[o + 4]! * show, 0); m++;
      }
    }
    for (let i = m; i < BENDS; i++) this.bends[i]!.z = 0;
    this.star.instanceCount = n; this.shade.instanceCount = m; if (n) this.sA.needsUpdate = this.sB.needsUpdate = true; if (m) this.dA.needsUpdate = this.dB.needsUpdate = true;

    const you = view.lights[view.lights.length - 1], a = view.phase === 'play' ? view.aim : null; if (you) this.u.uYou.value.set(you.pos.x, you.pos.y, 0, 0);
    const key = a ? (a.seed !== null ? a.seed : 100000 + (a.light ?? 0)) : -1; if (key !== this.aimKey) { if (key >= 0) this.aimAge = 0; this.aimKey = key; } this.aimAge += dt;
    this.aimOn = a ? 1 : this.aimOn * Math.exp(-dt * 26);
    if (a) {
      let R = 0.215; const C = this.u.uAimC.value; C.set(0.74, 0.92, 1);
      if (a.light !== null) { R = 0.34; const h = HUE(view.lights[a.light]?.hue ?? -2); C.set(0.35 + 0.65 * h[0], 0.35 + 0.65 * h[1], 0.35 + 0.65 * h[2]); } else for (const s of list) if (s.seed.id === a.seed) { if (s.seed.kind !== 'star') R = 0.76; break; }
      this.u.uAim.value.set(a.pos.x, a.pos.y, 0, 1); this.u.uAim2.value.set(R, this.aimAge, view.charge ?? 1, 0);
    }
    this.u.uAim.value.w = this.aimOn * (you?.alpha ?? 0); this.aimMesh.visible = this.aimOn > 0.01;
  }
}
const H5: RGB[] = [[0.16, 1, 0.6], [0.08, 0.68, 1], [0.14, 0.32, 1], [0.4, 0.23, 1], [0.72, 0.22, 1]];
const HUE = (h: number): RGB => (h < -1.5 ? [0.7, 0.9, 1] : h < -0.5 ? [1, 0.17, 0.36] : H5[Math.round(h) % 5]!);
