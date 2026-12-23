import * as THREE from 'three';
import type { View } from '../core/types';
import { COLORS, LINE_FS, LINE_VS } from './glsl';
import { mesh, sceneMat, stripGeo, type Frame } from './util';

const MAX = 24;
/** A string between two lights. Its modes swing with the energy it was given. */
export class Threads {
  readonly mesh: THREE.Mesh; private geo: THREE.InstancedBufferGeometry;
  private energy = new Float32Array(MAX); private flare = new Float32Array(MAX);
  /** it has just cut something */
  cut(i: number): void { if (i >= 0 && i < MAX) { this.flare[i] = 1; this.energy[i] = Math.max(this.energy[i]!, 0.7); } }
  readonly u = {
    uA: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uB: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
    uE: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uShow: { value: 1 }, uRose: { value: 0 },
  };
  constructor(frame: Frame) {
    this.geo = stripGeo(160, 0);
    this.mesh = mesh(this.geo, sceneMat(frame, this.u, COLORS + LINE_VS + /* glsl */ `
in vec2 aV; out vec3 vC; out float vU; uniform vec4 uA[${MAX}], uB[${MAX}], uE[${MAX}]; uniform float uShow, uRose;
vec3 at(float u, int k, float s){
  vec3 a = uA[k].xyz, b = uB[k].xyz; vec2 d = b.xy-a.xy; float L = length(d); vec2 n = L > 1e-3 ? vec2(-d.y,d.x)/L : vec2(0.);
  float e = uE[k].x; float amp = (.018 + .24*e)*min(1.,L*.35);
  float t = uTime + float(k)*3.1; float ph = s*.62;
  float y = sin(PI*u)*cos(t*21.+ph)*.75 + sin(TAU*u)*cos(t*31.-ph*1.4)*.45 + sin(3.*PI*u)*cos(t*43.+ph*2.)*.32*(.4+e) + sin(5.*PI*u)*cos(t*62.+ph)*.16*e;
  y *= mix(1., .55, abs(s)*.0);
  vec3 P = mix(a,b,u); P.xy += n*y*amp*(1.-.22*abs(s)); return P;
}
void main(){
  int k = gl_InstanceID/3; float s = float(gl_InstanceID%3)-1.; float u = aV.x/159.;
  gl_Position = lineClip(at(u-.006,k,s),at(u,k,s),at(u+.006,k,s),aV.y, (abs(s)<.5 ? 1.05 : .72)*(1. + 1.3*uE[k].z));
  float e = uE[k].x; vec3 ca = hueCol(uA[k].w), cb = hueCol(uB[k].w);
  vec3 me = mix(vec3(.75,.92,1.), vec3(1.,.36,.50), uRose); if (uA[k].w < -1.5) ca = me; if (uB[k].w < -1.5) cb = me;
  vC = mix(ca, cb, smoothstep(.12,.88,u));
  float node = .75 + .25*cos(TAU*(u*2.-uTime*.35));
  vC *= (abs(s)<.5 ? .85+2.1*e : .15+.75*e)*node*uE[k].y*uShow; vC += mix(vC, vec3(1.,.74,.36), .75)*uE[k].z*uE[k].z*(abs(s)<.5 ? 3.6 : 1.)*uShow;
  vC *= smoothstep(0.,.03,u)*smoothstep(1.,.97,u);
}`, LINE_FS + `in vec3 vC; void main(){ o = vec4(vC*lineI(), 0.); }`), 9);
  }
  update(view: View, dt: number, zOf: (i: number) => number): void {
    const n = Math.min(view.threads.length, MAX); let m = 0;
    for (let i = 0; i < n; i++) {
      const t = view.threads[i]!, a = view.lights[t.a], b = view.lights[t.b]; if (!a || !b) continue;
      this.flare[i] = this.flare[i]! * Math.exp(-dt * 6.5); this.energy[i] = Math.max(t.energy, this.energy[i]! * Math.exp(-dt * 5));
      this.u.uA.value[m]!.set(a.pos.x, a.pos.y, zOf(t.a), a.hue); this.u.uB.value[m]!.set(b.pos.x, b.pos.y, zOf(t.b), b.hue);
      this.u.uE.value[m]!.set(this.energy[i]!, Math.min(a.alpha, b.alpha) * (0.30 + 0.70 * Math.max(this.energy[i]!, i === n - 1 || t.b === view.lights.length - 1 || t.a === view.lights.length - 1 ? Math.min(a.focus, b.focus) : 0.4 * Math.max(a.focus, b.focus))), this.flare[i]!, 0); m++;
    }
    this.geo.instanceCount = m * 3; this.mesh.visible = m > 0;
  }
}
