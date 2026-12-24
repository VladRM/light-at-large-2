import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { clamp, damp, mesh, quadGeo, sceneMat, smooth, type Frame } from '../../render/util';
import { RINGNOISE } from './batch';
import { CALM } from '../game';
import type { GameEvent, View } from '../types';

/** 'still': what is left of your stillness, a hair of ice-blue light round the head which grows shorter while the world stands. */
export class Calm {
  readonly mesh: THREE.Mesh; private show = 0; private left = 1; private spent = 0; private low = 0; private lit = 9; private out = 9; private beat = 0;
  private u = { uAt: { value: new THREE.Vector4() }, /** left 0..1, spent, nearly spent, pulse */ uC: { value: new THREE.Vector4(1, 0, 0, 0) }, /** seconds since a loop filled it, since it ran out; where stopping works again */ uE: { value: new THREE.Vector3(9, 9, CALM.back) } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*1.9; gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, NOISE + RINGNOISE + /* glsl */ `
in vec2 p; uniform vec4 uAt, uC; uniform vec3 uE;
void main(){
  float r = length(p); if (r > 1.88) discard; float R = uAt.z, px = max(fwidth(p.x),1e-5), a = atan(p.y,p.x), s = fract(.25-a/TAU+1.), left = uC.x, x = r-R;
  vec3 ice = vec3(.56,.80,1.18), warm = vec3(1.,.66,.36), dim = vec3(.62,.60,.78), c = mix(mix(ice, warm, uC.z), dim, uC.y), C = vec3(0.);
  float w = max(px*.9,.0105), lit = exp(-uE.x*4.2), arc = left > .996 ? 1. : smoothstep(left+.004, left-.004, s);
  C += c*ln(x, max(px*.7,.006))*.13;                                                    // the whole of it, barely there
  C += mix(c, vec3(1.), .25)*ln(x, w)*arc*(1.35-.55*uC.y+.8*uC.z)*(1.-.45*uC.z*uC.w) + c*exp(-abs(x)*17.)*.20*arc*(1.-.5*uC.y);
  if (left > .004 && left < .996) { vec2 t = p - R*vec2(sin(left*TAU), cos(left*TAU)); C += mix(c, vec3(1.), .55)*exp(-dot(t,t)*900.)*2.4*(1.-.5*uC.y); }   // its end is a small star
  if (uC.y > .01) { float d = (s-uE.z)*TAU*R; C += ice*exp(-sq(d/.012))*smoothstep(.055,.035,abs(x))*.8*uC.y; }                                          // from here on you can stop again
  C += (ice+.35)*(ln(x, w*1.5)*2.2 + exp(-abs(x)*7.)*.42)*lit;                           // a loop has filled it
  C *= uAt.w;
  if (uE.y < .9) { float k = uE.y/.9, Q = R + .62*(1.-pow(1.-k,2.4)), g = smoothstep(.10+.9*k, .55+.5*k, wn((a/TAU+.5)*22., 3., 22.)+.35*(1.-k)); C += mix(warm, dim, k)*(ln(r-Q, w*(1.+1.5*k))*1.7 + exp(-abs(r-Q)*9.)*.16)*g*pow(1.-k,1.5); }   // it comes undone
  o = vec4(C, 0.);
}`), order); this.mesh.visible = false;
  }
  onEvent(e: GameEvent): void { if (e.type !== 'calm') return; if (e.now === 'full') this.lit = 0; else if (e.now === 'back') this.lit = 0.22; else if (e.now === 'out') this.out = 0; }
  clear(): void { this.lit = this.out = 9; this.show = this.spent = this.low = 0; this.left = 1; }
  /** quietly gone when you fly and have all of it */
  update(v: View, dt: number, fade: number): void {
    const on = v.twist === 'still' && v.phase === 'play' && v.act < 5 && !v.choosing, calm = clamp(v.calm ?? 1), rest = 1 - clamp((Math.hypot(v.head.vel.x, v.head.vel.y) - 1.5) / 4); this.lit += dt; this.out += dt;
    this.left = damp(this.left, calm, 16, dt); const want = !on ? 0 : Math.max(rest * 0.95, v.spent ? 0.85 : 0, 0.62 * smooth(1, 0.9, calm), Math.exp(-this.lit * 3)); this.show = damp(this.show, want, want > this.show ? 14 : 4, dt);
    this.spent = damp(this.spent, v.spent ? 1 : 0, 7, dt); this.low = damp(this.low, !v.spent && calm < CALM.low ? 1 : 0, 6, dt); this.beat += dt * 6.2832 * 1.5;
    this.mesh.visible = (this.show > 0.004 || this.out < 0.9) && fade > 0.01; this.u.uAt.value.set(v.head.pos.x, v.head.pos.y, 0.7, this.show * fade); this.u.uC.value.set(this.left, this.spent, this.low, 0.5 + 0.5 * Math.sin(this.beat)); this.u.uE.value.set(this.lit, on ? this.out : 9, CALM.back);
  }
}
