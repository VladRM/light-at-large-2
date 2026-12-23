import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { HITS, Pass, PingPong, mesh, quadGeo, sceneMat, type Frame } from '../../render/util';
void HITS;
/** Fine dust all over the field, almost unseen at rest. It shows what space does: hollows drink it, births throw it, a leap parts it. */
export class Motes {
  readonly mesh: THREE.Mesh; private pos: PingPong; private sim: Pass;
  readonly u = {
    uPos: { value: null as THREE.Texture | null }, uDt: { value: 1 / 60 }, uReset: { value: 1 }, uGain: { value: 1 }, uHot: { value: new THREE.Vector3(1, 1, 1) }, uTint: { value: new THREE.Vector3(1, 1, 1) },
    uSuck: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uMe: { value: new THREE.Vector4() }, uLeap: { value: new THREE.Vector4() }, uLeapT: { value: 9 },
  };
  constructor(frame: Frame, order: number, type: THREE.TextureDataType, side = 150) {
    this.pos = new PingPong(side, side, type, THREE.NearestFilter);
    this.sim = new Pass({ ...frame, ...this.u }, NOISE + /* glsl */ `
uniform sampler2D uPos; uniform float uDt, uReset, uTime, uLeapT; uniform vec4 uHits[12], uSuck[4], uMe, uLeap; const vec2 BOX = vec2(11.,6.4);
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); float id = float(c.x + c.y*8192); vec4 h = h41(id*.731+1.7), s = texelFetch(uPos, c, 0);
  float P = 11.+12.*h.x, ph = uTime/P + h.y, gen = floor(ph); vec4 g = h41(id*1.13 + gen*17.77);
  if (uReset > .5 || gen != floor((uTime-uDt)/P + h.y)) { o = vec4((g.xy*2.-1.)*BOX, 0., 0.); return; }
  vec2 p = s.xy, v = s.zw; float n = vnoise(p*.55 + uTime*.07)*TAU*2.; vec2 want = .05*vec2(cos(n), sin(n)); float quick = 2.2+2.*h.w;
  { vec2 d = p-uMe.xy; float f = exp(-dot(d,d)*3.); want += uMe.zw*f*(.35+.5*h.z); quick += 6.*f; }
  for (int i = 0; i < 4; i++){ vec4 q = uSuck[i]; if (q.w < .01) continue; vec2 d = p-q.xy; float l = length(d)+1e-3, R = q.z*2.3, f = q.w*exp(-l*l/(R*R)); if (l < .13+.10*h.z) { o = vec4((g.zw*2.-1.)*BOX, 0., 0.); return; }
    want += f*(-d*(9.+3.*h.z) + vec2(-d.y,d.x)*7.)/(l+.45); quick += 9.*f; }
  v = mix(v, want, 1.-exp(-uDt*quick));
  for (int i = 0; i < 12; i++){ vec4 q = uHits[i]; if (q.w <= 0. || q.z > 1.2) continue; vec2 d = p-q.xy; float l = length(d)+1e-3, x = (l-.2-q.z*6.)/(.45+.8*q.z); v += d/l*exp(-x*x)*min(q.w,2.2)*uDt*30.*exp(-q.z*3.)*(.12+1.5*h.z*h.z*h.w); }
  if (uLeapT < .14) { vec2 ab = uLeap.zw-uLeap.xy; float l2 = dot(ab,ab)+1e-4, k = clamp(dot(p-uLeap.xy,ab)/l2,0.,1.); vec2 d = p-uLeap.xy-ab*k; float l = length(d)+1e-3; v += (d/l*26. + ab/sqrt(l2)*30.)*exp(-l*l/.12)*uDt*(.4+.9*h.z); }
  o = vec4(p + v*uDt, v);
}`);
    this.mesh = mesh(quadGeo(side * side), sceneMat(frame, this.u, NOISE + /* glsl */ `
in vec2 aV; out vec2 q; out vec3 vC; uniform sampler2D uPos; uniform float uGain; uniform vec3 uTint, uHot;
void main(){
  int id = gl_InstanceID; ivec2 c = ivec2(id%${side}, id/${side}); vec4 s = texelFetch(uPos,c,0), h = h41(float(c.x+c.y*8192)*.731+1.7), g = h41(float(id)*.37+9.1); q = aV*2.; vC = vec3(0.); gl_Position = vec4(2.,2.,2.,1.);
  float ph = fract(uTime/(11.+12.*h.x)+h.y), a = smoothstep(0.,.12,ph)*smoothstep(1.,.86,ph); float sp = length(s.zw); vec2 d = sp > .02 ? s.zw/sp : vec2(1.,0.); a *= smoothstep(6.4,5.2,abs(s.y))*smoothstep(11.,9.6,abs(s.x));
  float stir = smoothstep(.35,5.,sp), big = pow(g.y,16.); float br = (.008+.022*g.z*g.z+.13*big)*uGain + stir*(.10+1.5*g.z*g.z*g.z); br *= a; if (br < .004) return;
  float px = .62*uUnit/uPx, w = (.55+.3*g.z+.8*big)*uUnit, dim = min(w/px,1.); w = max(w,px); float len = w + min(sp*.014,.22)*(.5+.8*g.w);
  vC = mix(mix(uTint, vec3(1.,.95,.9), .35), mix(uHot, vec3(1.,.95,.9), .25+.3*g.x), stir)*br*dim*(w/len*.75+.25*stir);
  gl_Position = uVP*vec4(s.xy + d*aV.x*len*2. + vec2(-d.y,d.x)*aV.y*w*2., 0., 1.); gl_Position.z = 0.;
}`, /* glsl */ `in vec2 q; in vec3 vC; void main(){ o = vec4(vC*exp(-dot(q,q)*1.1), 0.); }`), order);
  }
  reset(): void { this.u.uReset.value = 1; }
  leap(ax: number, ay: number, bx: number, by: number): void { this.u.uLeap.value.set(ax, ay, bx, by); this.u.uLeapT.value = 0; }
  step(r: THREE.WebGLRenderer, dt: number): void { const u = this.u; u.uLeapT.value += dt; u.uDt.value = Math.min(dt, 1 / 30); u.uPos.value = this.pos.a.texture; this.sim.draw(r, this.pos.b); this.pos.swap(); u.uPos.value = this.pos.a.texture; u.uReset.value = 0; }
}
