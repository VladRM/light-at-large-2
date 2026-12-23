import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { Pass, rt } from '../../render/util';

const LEVELS = 6;
/** Six-level bloom, film curve, a trace of colour fringing at the edges, vignette, grain, dither. */
export class Post {
  private down: THREE.WebGLRenderTarget[] = []; private up: THREE.WebGLRenderTarget[] = [];
  private pDown: Pass; private pUp: Pass; readonly final: Pass;
  constructor(private type: THREE.TextureDataType) {
    for (let i = 0; i < LEVELS; i++) { this.down.push(rt(4, 4, type)); this.up.push(rt(4, 4, type)); }
    this.pDown = new Pass({ uT: { value: null }, uTx: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, /* glsl */ `
uniform sampler2D uT; uniform vec2 uTx; uniform float uFirst;
vec3 s(vec2 d){ return min(texture(uT, uv+d*uTx).rgb, vec3(24.)); }
float kw(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))); }
void main(){
  vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2));
  vec3 j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1));
  if (uFirst > .5){ // weigh down single hot pixels: no fireflies, no flicker
    vec3 q0=(j+k+l+m)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25;
    float w0=.5*kw(q0),w1=.125*kw(q1),w2=.125*kw(q2),w3=.125*kw(q3),w4=.125*kw(q4);
    o = vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4),1.); return; }
  o = vec4(e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125,1.);
}`);
    this.pUp = new Pass({ uT: { value: null }, uB: { value: null }, uTx: { value: new THREE.Vector2() }, uMix: { value: 1 }, uSelf: { value: 1 } }, /* glsl */ `
uniform sampler2D uT, uB; uniform vec2 uTx; uniform float uMix, uSelf;
#define S(x,y) texture(uB, uv+vec2(x,y)*uTx).rgb
void main(){ vec3 b = (S(0,0)*4. + (S(1,0)+S(-1,0)+S(0,1)+S(0,-1))*2. + S(1,1)+S(-1,1)+S(1,-1)+S(-1,-1))/16.;
  o = vec4(texture(uT,uv).rgb*uSelf + b*uMix, 1.); }`);
    this.final = new Pass({ uT: { value: null }, uB: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uDanger: { value: 0 }, uSlow: { value: 0 }, uHold: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uHurt: { value: new THREE.Vector4(0.5, 0.5, 9, 0) }, uBloom: { value: 0.085 }, uExp: { value: 1 }, uDrain: { value: 0 }, uIris: { value: new THREE.Vector4(0.5, 0.5, 1, 0) }, uFlood: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uPain: { value: 0 }, /** still: how much is frozen, how far round you it is alive, time running backwards */ uStill: { value: new THREE.Vector4() }, uHere: { value: new THREE.Vector2(0.5, 0.5) }, uFringe: { value: 1 }, uFade: { value: 1 }, uAspect: { value: 1.78 } }, NOISE + /* glsl */ `
uniform sampler2D uT, uB; uniform vec4 uHold; uniform vec2 uRes; uniform float uTime, uDanger, uSlow, uBloom, uExp, uFringe, uFade, uAspect, uDrain, uPain; uniform vec4 uHurt, uIris, uFlood, uStill; uniform vec2 uHere;
vec3 film(vec3 x){ // soft shoulder on the brightest channel, hue kept, only the hottest light turns white
  float m = max(x.r,max(x.g,x.b)) + 1e-6; vec3 h = x/m;
  float t = 1.-exp(-m*1.25 - .22*m*m/(1.+m));
  float w = smoothstep(1.1, 6.5, m); h = mix(h, vec3(1.), w*.92);
  vec3 a = h*t; vec3 b = 1.-exp(-x*1.25);
  return mix(a, b, .35);
}
vec3 srgb(vec3 c){ return mix(12.92*c, 1.055*pow(max(c,vec3(1e-6)), vec3(1./2.4))-.055, step(.0031308, c)); }
void main(){
  float grey = 0.; vec2 at = uv;
  if (uHurt.z < .8){                                    // a shade was touched: a ripple which takes the colour with it
    vec2 h = (uv-uHurt.xy)*vec2(uAspect,1.); float r = length(h)+1e-4, t = uHurt.z, x = (r - t*1.9)/.10, g = exp(-t*5.)*smoothstep(.8,.5,t);
    at += h/r/vec2(uAspect,1.)*x*exp(-x*x)*.020*g; grey = (.75*exp(-x*x) + .8*smoothstep(0.,-1.,x))*exp(-t*3.2)*smoothstep(.8,.4,t); }
  vec2 d = uv-.5; float e = dot(d*vec2(uAspect/1.78,1.),d*vec2(uAspect/1.78,1.));
  vec2 k = d*e*(.0052*uFringe + .017*uSlow);
  vec3 c = vec3(texture(uT,at+k).r, texture(uT,at).g, texture(uT,at-k).b);
  vec3 b = vec3(texture(uB,uv+k*2.).r, texture(uB,uv).g, texture(uB,uv-k*2.).b);
  vec3 x = (c + b*uBloom)*uExp; x = mix(x, vec3(dot(x,vec3(.3,.55,.15)))*vec3(.80,.86,1.)*.62, grey);
  // time moves when you move: round you it is alive, further out the world stands like glass
  if (uStill.x > .002 || uStill.z > .002) {
    float hd = length((uv-uHere)*vec2(uAspect,1.)), fr = uStill.x*smoothstep(uStill.y-.16, uStill.y+.16, hd); vec2 tx = 1.25/uRes;
    vec3 n = (texture(uT,uv+vec2(tx.x,0.)).rgb+texture(uT,uv-vec2(tx.x,0.)).rgb+texture(uT,uv+vec2(0.,tx.y)).rgb+texture(uT,uv-vec2(0.,tx.y)).rgb)*.25; x = max(x + clamp(c-n,-.35,.35)*.85*fr, 0.);
    float l0 = dot(x,vec3(.32,.50,.18)); x = mix(x, l0*vec3(.70,.90,1.16), .66*fr)*(1.+.12*fr); x += vec3(.0010,.0022,.0040)*fr;
    vec3 rev = vec3(x.b*.94+x.g*.10, x.g*.84+x.b*.05, x.r*1.0+x.g*.12); x = mix(x, rev, uStill.z); }
  // the breath before a star: everything is gone but one point
  if (uHold.z > 0.){ vec2 h = (uv-uHold.xy)*vec2(uAspect,1.); float hr = length(h); x *= mix(1., .015 + .5*smoothstep(.25,1.1,hr), uHold.z); }
  x *= mix(1., mix(.44, .26, max(uDanger*.6, uSlow)), smoothstep(mix(.10,.06,max(uDanger*.6,uSlow)), mix(.62,.46,uDanger), e));
  // the last breath: colour leaves, the dark closes in; when you are saved, both flood back from where it happened
  if (uDrain > .002 || uIris.w > .002) {
    vec2 as = vec2(uAspect,1.); float hd = length((uv-uIris.xy)*as), back = 0., front = 0.; if (uFlood.w > 0.) { float fd = length((uv-uFlood.xy)*as); back = smoothstep(uFlood.z, uFlood.z-.10, fd); front = exp(-sq((fd-uFlood.z+.02)/.012)) + .16*exp(-max(uFlood.z-fd,0.)*9.)*step(fd,uFlood.z); }
    float dr = uDrain*(1.-back)*(1.-.45*exp(-sq(hd/.20))); x = mix(x, vec3(dot(x,vec3(.34,.50,.16)))*vec3(.82,.90,1.), dr);
    float R = uIris.z; x *= mix(1., .010+.99*smoothstep(R+.17, R-.03, hd), uIris.w*(1.-back)); x += (vec3(1.,.74,.42)*.10 + x*.9)*front*uFlood.w*(1.-smoothstep(.9,2.,uFlood.z));
  }
  // pain: a short darkening, a thin breath of ember red at the very border; the middle is never tinted
  if (uPain > .002) { float ed = min(min(uv.x,1.-uv.x)*uAspect, min(uv.y,1.-uv.y)); x *= 1.-.70*uPain*smoothstep(.16,.60,length(d)); x += vec3(.060,.006,.003)*uPain*exp(-ed*60.); }
  x *= uFade;
  vec3 y = film(max(x,0.));
  y = mix(y, y*y*(3.-2.*y), .22);                       // a little more velvet in the blacks
  y = srgb(clamp(y,0.,1.));
  vec2 px = uv*uRes; float t = fract(uTime*7.13)*61.;
  float n = h21(px+t) + h21(px*1.31+t+19.) - 1.;
  float l = dot(y,vec3(.3,.6,.1)); y += n*(1./255. + .010*(1.-abs(2.*l-1.))*.8);
  o = vec4(y, 1.);
}`);
  }
  resize(w: number, h: number): void {
    for (let i = 0; i < LEVELS; i++) { const k = 2 ** (i + 1); this.down[i]!.setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))); this.up[i]!.setSize(this.down[i]!.width, this.down[i]!.height); }
  }
  render(r: THREE.WebGLRenderer, hdr: THREE.WebGLRenderTarget, out: THREE.WebGLRenderTarget | null, w: number, h: number): void {
    let src = hdr; const D = this.pDown.u;
    for (let i = 0; i < LEVELS; i++) { D.uT!.value = src.texture; D.uTx!.value.set(1 / src.width, 1 / src.height); D.uFirst!.value = i === 0 ? 1 : 0; this.pDown.draw(r, this.down[i]!); src = this.down[i]!; }
    const U = this.pUp.u; let b = this.down[LEVELS - 1]!;
    // tight glow strong, wide glow present but thin
    const self = [1, 0.85, 0.65, 0.42, 0.28];
    for (let i = LEVELS - 2; i >= 0; i--) {
      U.uT!.value = this.down[i]!.texture; U.uB!.value = b.texture; U.uTx!.value.set(1 / b.width, 1 / b.height); U.uSelf!.value = self[i]; U.uMix!.value = 0.8;
      this.pUp.draw(r, this.up[i]!); b = this.up[i]!;
    }
    const F = this.final.u; F.uT!.value = hdr.texture; F.uB!.value = b.texture; F.uRes!.value.set(w, h); F.uAspect!.value = w / h;
    this.final.draw(r, out);
  }
  dispose(): void { for (const t of [...this.down, ...this.up]) t.dispose(); this.pDown.dispose(); this.pUp.dispose(); this.final.dispose(); }
}
