import * as THREE from 'three';
import { NOISE } from './glsl';
import { Pass, PingPong, mesh, quadGeo, sceneMat, type Frame } from './util';

export const BOX = { x: 13.5, y: 7.5 } as const; // half extent of the fluid, field units
const GW = 270, GH = 150, DYE = 2;
export const MAX_STIR = 16;

const GRID = `uniform vec2 uBox, uTexel; const float DX = ${(2 * BOX.x / GW).toFixed(5)};\n`;

/** A small, real 2D incompressible fluid. The lights drag it; it carries dye and dust. */
export class Fluid {
  vel: PingPong; dye: PingPong; private pre: PingPong;
  private advect: Pass; private force: Pass; private div: Pass; private jacobi: Pass; private grad: Pass; private ink: Pass;
  readonly u = {
    uBox: { value: new THREE.Vector2(BOX.x, BOX.y) }, uTexel: { value: new THREE.Vector2(1 / GW, 1 / GH) },
    uDt: { value: 1 / 60 }, uN: { value: 0 },
    uSeg: { value: Array.from({ length: MAX_STIR }, () => new THREE.Vector4()) }, // from, to
    uSv: { value: Array.from({ length: MAX_STIR }, () => new THREE.Vector4()) },  // velocity, strength
    uSc: { value: Array.from({ length: MAX_STIR }, () => new THREE.Vector3()) },
    uVel: { value: null as THREE.Texture | null }, uSrc: { value: null as THREE.Texture | null },
    uPre: { value: null as THREE.Texture | null }, uDyeT: { value: null as THREE.Texture | null },
    uTime: { value: 0 }, uSmoke: { value: 1 },
  };
  readonly smoke: THREE.Mesh;

  constructor(frame: Frame, type: THREE.TextureDataType) {
    this.vel = new PingPong(GW, GH, type); this.pre = new PingPong(GW, GH, type, THREE.NearestFilter); this.dye = new PingPong(GW * DYE, GH * DYE, type);
    const u = this.u;
    this.advect = new Pass(u, GRID + /* glsl */ `
uniform sampler2D uVel, uSrc; uniform float uDt;
void main(){ vec2 v = texture(uVel, uv).xy; vec2 b = uv - v*uDt/(2.*uBox);
  o = texture(uSrc, b) * exp(-uDt*1.15); vec2 e = smoothstep(vec2(0.),vec2(.04),uv)*smoothstep(vec2(1.),vec2(.96),uv); o *= e.x*e.y; }`);
    this.force = new Pass(u, GRID + NOISE + /* glsl */ `
uniform sampler2D uVel; uniform float uDt, uTime; uniform int uN; uniform vec4 uSeg[${MAX_STIR}], uSv[${MAX_STIR}];
void main(){
  vec2 p = (uv*2.-1.)*uBox; vec2 v = texture(uVel, uv).xy;
  // vorticity confinement keeps the little curls alive
  float L = texture(uVel,uv-vec2(uTexel.x,0)).y, R = texture(uVel,uv+vec2(uTexel.x,0)).y;
  float B = texture(uVel,uv-vec2(0,uTexel.y)).x, T = texture(uVel,uv+vec2(0,uTexel.y)).x;
  vec2 k = uTexel*2.;
  #define CURL(q) (texture(uVel,(q)+vec2(uTexel.x,0)).y-texture(uVel,(q)-vec2(uTexel.x,0)).y-texture(uVel,(q)+vec2(0,uTexel.y)).x+texture(uVel,(q)-vec2(0,uTexel.y)).x)
  float w = R-L-T+B;
  vec2 eta = vec2(abs(CURL(uv+vec2(k.x,0)))-abs(CURL(uv-vec2(k.x,0))), abs(CURL(uv+vec2(0,k.y)))-abs(CURL(uv-vec2(0,k.y))));
  eta /= length(eta) + .02; v += vec2(eta.y,-eta.x)*w*uDt*5.5;
  for (int i = 0; i < uN; i++){
    vec2 a = uSeg[i].xy, ab = uSeg[i].zw - a; float h = clamp(dot(p-a,ab)/(dot(ab,ab)+1e-5),0.,1.);
    float d2 = dot(p-a-ab*h, p-a-ab*h); float g = exp(-d2/.085)*uSv[i].w;
    v = mix(v, uSv[i].xy*.85, g*(1.-exp(-uDt*16.)));
  }
  float r = length(p); v *= smoothstep(.72, 1.15, r);
  o = vec4(clamp(v,-18.,18.), 0., 1.);
}`);
    this.div = new Pass(u, GRID + /* glsl */ `
uniform sampler2D uVel; void main(){
  float L = texture(uVel,uv-vec2(uTexel.x,0)).x, R = texture(uVel,uv+vec2(uTexel.x,0)).x;
  float B = texture(uVel,uv-vec2(0,uTexel.y)).y, T = texture(uVel,uv+vec2(0,uTexel.y)).y;
  o = vec4(.5*(R-L+T-B)*DX, 0., 0., 1.); }`);
    this.jacobi = new Pass({ ...u, uDiv: { value: null } }, GRID + /* glsl */ `
uniform sampler2D uPre; uniform sampler2D uSrc; void main(){ ivec2 c = ivec2(gl_FragCoord.xy); ivec2 m = textureSize(uPre,0)-1;
  float p = texelFetch(uPre,min(c+ivec2(1,0),m),0).x+texelFetch(uPre,max(c-ivec2(1,0),ivec2(0)),0).x+texelFetch(uPre,min(c+ivec2(0,1),m),0).x+texelFetch(uPre,max(c-ivec2(0,1),ivec2(0)),0).x;
  float d = texelFetch(uSrc,c,0).x; o = vec4((p-d)*.25, 0., 0., 1.); }`);
    this.grad = new Pass(u, GRID + /* glsl */ `
uniform sampler2D uPre, uVel; void main(){ ivec2 c = ivec2(gl_FragCoord.xy); ivec2 m = textureSize(uPre,0)-1;
  vec2 g = vec2(texelFetch(uPre,min(c+ivec2(1,0),m),0).x-texelFetch(uPre,max(c-ivec2(1,0),ivec2(0)),0).x,
                texelFetch(uPre,min(c+ivec2(0,1),m),0).x-texelFetch(uPre,max(c-ivec2(0,1),ivec2(0)),0).x);
  o = vec4(texelFetch(uVel,c,0).xy - .5*g/DX, 0., 1.); }`);
    this.ink = new Pass(u, GRID + /* glsl */ `
uniform sampler2D uVel, uSrc; uniform float uDt; uniform int uN; uniform vec4 uSeg[${MAX_STIR}], uSv[${MAX_STIR}]; uniform vec3 uSc[${MAX_STIR}];
void main(){ vec2 v = texture(uVel, uv).xy; vec2 p = (uv*2.-1.)*uBox;
  vec3 c = texture(uSrc, uv - v*uDt/(2.*uBox)).rgb * exp(-uDt*.72);
  for (int i = 0; i < uN; i++){
    vec2 a = uSeg[i].xy, ab = uSeg[i].zw - a; float h = clamp(dot(p-a,ab)/(dot(ab,ab)+1e-5),0.,1.);
    vec2 q = p-a-ab*h; float g = exp(-dot(q,q)/.022)*uSv[i].w; c += uSc[i]*g*uDt*3.6*min(length(uSv[i].xy)*.35, 1.);
  }
  o = vec4(min(c, vec3(4.)), 1.); }`);

    const mat = sceneMat(frame, { uDyeT: u.uDyeT, uBox: u.uBox, uSmoke: u.uSmoke }, /* glsl */ `
in vec2 aV; uniform vec2 uBox; out vec2 uv; void main(){ uv = aV*.5+.5; gl_Position = uVP*vec4(aV*uBox,0.,1.); }`, /* glsl */ `
in vec2 uv; uniform sampler2D uDyeT; uniform float uSmoke; void main(){ vec3 c = texture(uDyeT, uv).rgb; o = vec4(c*uSmoke*.075/(1.+dot(c,vec3(.4))), 0.); }`);
    this.smoke = mesh(quadGeo(1), mat, 2);
  }

  step(r: THREE.WebGLRenderer, dt: number): void {
    const u = this.u; u.uDt.value = Math.min(dt, 1 / 30);
    u.uVel.value = this.vel.a.texture; u.uSrc.value = this.vel.a.texture;
    this.advect.draw(r, this.vel.b); this.vel.swap();
    u.uVel.value = this.vel.a.texture; this.force.draw(r, this.vel.b); this.vel.swap();
    u.uVel.value = this.vel.a.texture; this.div.draw(r, this.vel.b); u.uSrc.value = this.vel.b.texture;
    for (let i = 0; i < 14; i++) { u.uPre.value = this.pre.a.texture; this.jacobi.draw(r, this.pre.b); this.pre.swap(); }
    u.uPre.value = this.pre.a.texture;
    // vel.b holds the divergence: write the result into pre.b's sibling is not possible, so reuse vel.b last
    u.uSrc.value = null; this.grad.draw(r, this.vel.b); this.vel.swap();
    u.uVel.value = this.vel.a.texture; u.uSrc.value = this.dye.a.texture; this.ink.draw(r, this.dye.b); this.dye.swap();
    u.uDyeT.value = this.dye.a.texture;
  }
}
