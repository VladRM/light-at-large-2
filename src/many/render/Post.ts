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
    this.final = new Pass({ uT: { value: null }, uB: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uDanger: { value: 0 }, uSlow: { value: 0 }, uHold: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uHurt: { value: new THREE.Vector4(0.5, 0.5, 9, 0) }, uBloom: { value: 0.085 }, uExp: { value: 1 }, uFringe: { value: 1 }, uFade: { value: 1 }, uAspect: { value: 1.78 } }, NOISE + /* glsl */ `
uniform sampler2D uT, uB; uniform vec4 uHold; uniform vec2 uRes; uniform float uTime, uDanger, uSlow, uBloom, uExp, uFringe, uFade, uAspect; uniform vec4 uHurt;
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
  // the breath before a star: everything is gone but one point
  if (uHold.z > 0.){ vec2 h = (uv-uHold.xy)*vec2(uAspect,1.); float hr = length(h); x *= mix(1., .015 + .5*smoothstep(.25,1.1,hr), uHold.z); }
  x *= mix(1., mix(.40, .14, max(uDanger*.7, uSlow)), smoothstep(mix(.10,.03,max(uDanger*.6,uSlow)), mix(.62,.46,uDanger), e));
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
