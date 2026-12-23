/** Shared GLSL. Everything is linear HDR, premultiplied "over" blending (alpha 0 = additive). */

export const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
#define PI 3.14159265359
#define TAU 6.28318530718
float sq(float x){ return x*x; }
#define pow(a, b) pow(max(a, 0.), b)   // .5+.5*cos() may round below zero, and one NaN is a hole in the picture
`;

/** Per-frame uniforms, shared by reference between all materials. */
export const FRAME = /* glsl */ `
uniform mat4 uVP;
uniform vec3 uCamRight, uCamUp;
uniform vec2 uHalf;      // half resolution in px
uniform float uPx;       // px per "1080p pixel"
uniform float uUnit;     // field units per "1080p pixel" at the field plane
uniform float uTime;     // monotonic
uniform float uFlow;     // time which runs backwards in chamber V
uniform float uDir;      // 1, or -1 when time runs backwards
uniform float uDist;     // distance of the flat camera
uniform float uBeat;     // 0..16
uniform float uPulse;    // decays after each beat
uniform float uSwell;    // decays after each hit
uniform float uTilt;
uniform vec4 uPupil;     // xyz, scale
uniform vec4 uHits[12];  // x, y, age, strength
uniform vec3 uHitCol[12];
`;

export const COLORS = /* glsl */ `
const vec3 GOLD = vec3(1.0, 0.56, 0.13);
const vec3 ROSE = vec3(1.0, 0.17, 0.36);
const vec3 WHITE = vec3(1.0, 0.95, 0.88);
vec3 hueCol(float h){
  if (h < -1.5) return WHITE;
  if (h < -0.5) return ROSE;
  int i = int(h + 0.5) % 5;
  if (i == 0) return vec3(0.16, 1.0, 0.60);
  if (i == 1) return vec3(0.08, 0.68, 1.0);
  if (i == 2) return vec3(0.14, 0.32, 1.0);
  if (i == 3) return vec3(0.40, 0.23, 1.0);
  return vec3(0.72, 0.22, 1.0);
}
`;

export const NOISE = /* glsl */ `
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec4 h41(float p){ vec4 q = fract(vec4(p) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
}
const mat2 ROT = mat2(.8, .6, -.6, .8);
float fbm(vec2 p, int oct){
  float a = .5, s = 0.;
  for (int i = 0; i < oct; i++){ s += a * vnoise(p); p = ROT * p * 2.03 + 17.3; a *= .5; }
  return s;
}
`;

/** Gravitational lens of the pupil: image -> source and source -> image. */
export const LENS = /* glsl */ `
vec2 lensInv(vec2 d, float re2){ float r2 = max(dot(d, d), .02); return d * (1. - re2 / r2); }
vec2 lensFwd(vec2 s, float re2){ float b = max(length(s), 1e-4); return s / b * (.5 * (b + sqrt(b*b + 4.*re2))); }
`;

/** Screen-space mitred line; core sigma in px, soft edge. */
export const LINE_VS = /* glsl */ `
out float vD;
flat out float vW;
out float vFade;
#ifndef NEARMAX
#define NEARMAX 3.
#endif
vec4 lineClip(vec3 a, vec3 b, vec3 c, float side, float sigma){
  vec4 A = uVP*vec4(a,1.), B = uVP*vec4(b,1.), C = uVP*vec4(c,1.);
  vFade = smoothstep(.4, 2.5, B.w);
  float persp = clamp(uDist / max(B.w, .5), .25, NEARMAX);
  float w = sigma * uPx * persp;
  float thin = min(w / .72, 1.);           // below a pixel: dimmer instead of thinner
  vFade *= thin; w = max(w, .72);
  vW = w;
  vec2 sa = A.xy/max(A.w,.2)*uHalf, sb = B.xy/max(B.w,.2)*uHalf, sc = C.xy/max(C.w,.2)*uHalf;
  vec2 d1 = sb-sa, d2 = sc-sb; float l1 = length(d1), l2 = length(d2);
  vec2 e1 = l1 > 1e-3 ? d1/l1 : (l2 > 1e-3 ? d2/l2 : vec2(1,0));
  vec2 e2 = l2 > 1e-3 ? d2/l2 : e1;
  vec2 t = e1+e2; float lt = length(t); t = lt > .2 ? t/lt : e1;
  float m = 1./max(dot(t,e2), .65);
  float hw = w*3.2 + 1.;
  vD = side*hw;
  B.w = max(B.w, .2);
  B.xy += vec2(-t.y,t.x)*side*hw*m/uHalf*B.w;
  B.z = 0.;
  return B;
}
`;
export const LINE_FS = /* glsl */ `
in float vD; flat in float vW; in float vFade;
float lineI(){ float x = vD/vW; return (exp(-x*x) + .035*exp(-abs(x)*.9)*(1.-smoothstep(2.2,3.3,abs(x)))) * vFade; }
`;
