import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, type Frame } from '../../render/util';
import { RINGNOISE } from './batch';
import { Copies, copyMat } from './tile';
import type { Strand } from './Filament';

/** You are on fire: a corona of flames which shrinks as the time runs out, and an arc that says how much is left. */
export class Blaze {
  readonly mesh: THREE.Mesh; private g = quadGeo(1); private cp = new Copies();
  readonly u = { uAt: { value: new THREE.Vector4() }, /** how much is left 0..1, strength, speed, how many it has taken */ uB: { value: new THREE.Vector4() } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(this.g, copyMat(frame, this.u, this.cp, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*2.7; gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; uniform vec4 uAt, uB;
void main(){
  float r = length(p); if (r > 2.68) discard; float left = uB.x, on = uB.y, px = max(fwidth(p.x),1e-5); vec2 v = uAt.zw, q = vec2(dot(p,vec2(-v.y,v.x)), dot(p,v)); float a = atan(p.y,p.x), behind = .5-.5*q.y/max(r,1e-3), t = uTime;
  float R = .30+.42*left; float reach = R*(.56+2.3*uB.z*pow(behind,5.)+.10*uB.w);       // tongues are longest where you come from
  float bend = a/TAU + (.05*sin(t*3.1)+.10*(vnoise(vec2(r*3.-t*5., 3.))-.5))*r; float n1 = wn(bend*13., r*4.6-t*7.5, 13.), n2 = wn(bend*31., r*7.5-t*11., 31.);
  float h = max(r-.15,0.)/reach; float f = clamp(1.25-h*1.05 - (1.-n1)*(.35+.75*h) - (1.-n2)*.35*h, 0., 1.); f = f*f*(3.-2.*f);
  vec3 hot = vec3(1.,.95,.82), gold = vec3(1.,.66,.22), red = vec3(1.,.26,.06); vec3 C = mix(mix(red, gold, smoothstep(.02,.42,f)), hot, smoothstep(.40,.95,f))*f*(1.5+2.2*f);
  // … and a tail, as long as there is time
  float bq = -q.y, L = (.55+1.35*left)*(.35+.65*uB.z), z = clamp(bq/L,0.,1.), n3 = wn(bq*3.1-t*8.5, 20., 4096.), n4 = wn(bq*6.5-t*14., q.x*11.+50., 4096.), wt = (.10+.17*left)*(1.-z)*(.62+.62*n3)+.012, sway = q.x+.09*sin(bq*4.6-t*10.)*z;
  float tf = clamp(1.-abs(sway)/wt,0.,1.)*sqrt(1.-z)*step(0.,bq)*smoothstep(.0,.30,1.15-z*.75-(1.-n4)*.8); C = max(C, mix(mix(red,gold,smoothstep(.0,.40,tf)), hot, smoothstep(.45,.95,tf))*tf*(1.6+1.9*(1.-z)));
  C += gold*(exp(-r*2.1)*.30 + exp(-r*1.0)*.050)*(.5+.5*left)*smoothstep(2.65,1.2,r);
  // the time that is left, a hair of light round the fire
  float Q = .92, sa = fract(.25-a/TAU+1.); float arc = smoothstep(left+.003, left-.003, sa); C += hot*ln(r-Q, max(px*.9,.0125))*arc*1.15 + gold*exp(-abs(r-Q)*16.)*.16*smoothstep(0.,.07,sa)*smoothstep(left,left-.07,sa); vec2 tip = Q*vec2(sin(left*TAU), cos(left*TAU)); C += hot*exp(-dot(p-tip,p-tip)*420.)*2.6*step(.002,left);
  o = vec4(C*on, 0.);
}`), order); this.mesh.visible = false;
  }
  place(): void { const a = this.u.uAt.value; this.g.instanceCount = this.cp.cover(a.x, a.y, a.x, a.y, 2.7); }
}

const EVERY = 7;
/** The whole line breaks at once: every piece of it flies its own way. */
export class Shards {
  readonly mesh: THREE.Mesh; private g = quadGeo(1); private cp = new Copies();
  readonly u;
  constructor(frame: Frame, private strand: Strand, order: number) {
    this.u = { uLine: { value: strand.tex }, uAge: { value: 9 }, uFromAt: { value: new THREE.Vector2() } };
    this.mesh = mesh(this.g, copyMat(frame, this.u, this.cp, NOISE + /* glsl */ `
in vec2 aV; out vec2 q; out vec3 vC; flat out float vL; uniform sampler2D uLine; uniform float uAge; uniform vec2 uFromAt;
void main(){
  int id = gl_InstanceID/2, side = gl_InstanceID%2, last = textureSize(uLine,0).x-1, i = id*${EVERY}; vec4 a = texelFetch(uLine, ivec2(min(i,last),0),0), b = texelFetch(uLine, ivec2(min(i+${EVERY},last),0),0); vec3 c = texelFetch(uLine, ivec2(min(i+3,last),1),0).rgb; vec4 h = h41(float(gl_InstanceID)*1.73+4.), g = h41(float(gl_InstanceID)*3.1+60.);
  vec2 d = b.xy-a.xy; float l = max(length(d),1e-4); vec2 t = d/l, n = vec2(-t.y,t.x); vec2 m = (a.xy+b.xy)*.5; float away = side == 0 ? 1. : -1.; vec2 w = normalize(m-uFromAt+1e-3);
  float k = 1.-exp(-uAge*5.5); vec2 v = n*away*(.35+1.6*h.x*h.x) + t*(h.y-.5)*1.3 + w*(.25+.9*h.z)*exp(-length(m-uFromAt)*.12); m += v*k*.95; float an = (g.x-.5)*7.*k, cc = cos(an), ss = sin(an); vec2 e = mat2(cc,ss,-ss,cc)*t;
  float len = l*(.46+.50*g.y)*(1.-.55*k), wd = .042*(1.-.6*k) + .8*uUnit/uPx; q = aV; vL = g.z; float fall = pow(max(1.-uAge/(.30+.40*g.w),0.),1.4);
  vC = mix(vec3(1.,.95,.88), c, smoothstep(.0,.35,k))*(6.*exp(-uAge*16.) + 2.3)*fall; if (fall <= 0. || h.w > .86) { gl_Position = vec4(2.,2.,2.,1.); return; }
  gl_Position = uVP*vec4(m + e*aV.x*len + vec2(-e.y,e.x)*aV.y*wd*2.2, 0., 1.); gl_Position.z = 0.;
}`, /* glsl */ `
in vec2 q; in vec3 vC; flat in float vL;
void main(){ float w = 1.-abs(q.x); w = min(w*1.6,1.)*(.55+.45*(q.x*(vL-.5)*2.)); float y = abs(q.y)*2.2; float s = exp(-sq(y/max(w,.08))*3.); o = vec4(vC*(s + exp(-y*2.4)*.16*w), 0.); }`), order); this.mesh.visible = false;
  }
  show(n: number): void { const b = this.strand.box; this.g.instanceCount = Math.max(1, Math.floor(n / EVERY) * 2) * this.cp.cover(b[0]!, b[1]!, b[2]!, b[3]!, 1.5); }
}
