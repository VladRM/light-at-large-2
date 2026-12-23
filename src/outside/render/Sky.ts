import * as THREE from 'three';
import { LENS, NOISE } from '../../render/glsl';
import { TileSky, TileStars } from './Endless';
import { Cosmos } from './Cosmos';
import { NEAR, TILE } from './tile';
import { Pass, mesh, quadGeo, rt, sceneMat, stripGeo, type Frame } from '../../render/util';

const RE2 = 1.75; // Einstein radius squared, in field units (times pupil scale squared)

/** Ripple of the background round recent hits, in field units. */
const RIPPLE = NEAR + /* glsl */ `
vec2 ripple(vec2 p){
  vec2 s = vec2(0.);
  for (int i = 0; i < 12; i++){
    vec4 h = uHits[i];
    if (h.w <= 0. || h.z > 2.) continue;
    vec2 d = nr(p - h.xy); float r = length(d) + 1e-3;
    float x = (r - .5 - h.z*5.5) / (.35 + h.z*.35);
    s += d/r * x*exp(-x*x) * h.w * .16 * exp(-h.z*2.6);
  }
  return s;
}`;

/** Inside out: r becomes R^2a * r^(1-2a). a 0 is the world as it is, 1 the inversion in the circle; half way everything lies on the circle. Its own inverse is exact, so stars and gas agree. */
const INVERT = /* glsl */ `
uniform vec4 uTurn;                                     // centre, radius, a
vec2 invert(vec2 q, float a){ if (abs(a) < .0005) return q; vec2 d = q-uTurn.xy; float r = length(d)+1e-4, x = log(r/uTurn.z)*(1.-2.*a); return uTurn.xy + d/r*uTurn.z*exp(clamp(x,-6.,2.6)); }
vec2 invertBack(vec2 q, float a){ if (abs(a) < .0005) return q; vec2 d = q-uTurn.xy; float r = length(d)+1e-4, k = 1.-2.*a; k = abs(k) < .02 ? .02 : k; return uTurn.xy + d/r*uTurn.z*exp(clamp(log(r/uTurn.z)/k,-6.,4.)); }
`;

/** What hangs in the field pulls the sky: eclipses bend it, a hollow drinks it. */
const WARP = /* glsl */ `
uniform vec4 uBend[10], uSuck[4];
${INVERT}
vec2 warpInv(vec2 q){
  q = invert(q, uTurn.w);
  for (int i = 0; i < 4; i++){ vec4 b = uSuck[i]; if (abs(b.w) < .002) continue; vec2 d = nr(q-b.xy); b.xy = q-d; float f = exp(-dot(d,d)/(b.z*b.z)), a = 1.9*b.w*f, c = cos(a), s = sin(a); q = b.xy + mat2(c,s,-s,c)*d*(1.+2.2*b.w*f); }
  for (int i = 0; i < 10; i++){ vec4 b = uBend[i]; if (b.z <= .001) continue; vec2 d = nr(q-b.xy); b.xy = q-d; float r2 = dot(d,d); q = b.xy + d*(1. - b.z/max(r2,.02)*exp(-r2*.55)); }
  return q;
}
`;

/** Nebula at low resolution, stars and trails at full resolution. All bent by the pupil. */
export class Sky {
  target: THREE.WebGLRenderTarget;
  private neb: Pass; readonly tile: TileSky; readonly tileStars: TileStars; readonly cosmos: Cosmos;
  readonly group = new THREE.Group(); readonly stars: THREE.Mesh; readonly arcs: THREE.Mesh;
  readonly u = {
    uLeft: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() },
    uNeb: { value: 0 }, uStars: { value: 0 }, uTrails: { value: 0 }, uMirror: { value: 1 },
    uPole: { value: new THREE.Vector2(8, 9) }, uSeed: { value: 0 },
    uSpan: { value: new THREE.Vector2(10, 5.7) }, // half extent of the screen in field units
    uPan: { value: new THREE.Vector2() },
    uLens: { value: new THREE.Vector4(0, 0, RE2, 1) }, // screen centre, re², visible
    uSky: { value: null as THREE.Texture | null }, uSkyRes: { value: new THREE.Vector2() },
    uDim: { value: 1 }, uPar: { value: new THREE.Vector2() }, uOpenSky: { value: 0 }, uVeil: { value: 1 }, uStarDim: { value: 1 },
    uBend: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, // eclipses: x, y, re²
    uTurn: { value: new THREE.Vector4(0, 0, 1, 0) },
    uNight: { value: 0 }, uLight: { value: null as THREE.Texture | null }, // how dark it is, what is lit
    ...TILE.u, /** no edge: how much of it, the size of a tile, one tile, you (x, y, strength) */ uTileK: { value: 0 }, uTileV: { value: new THREE.Vector2(12, 7.2) }, uSkyT: { value: null as THREE.Texture | null }, uEcho: { value: null as THREE.Texture | null }, uYou: { value: new THREE.Vector4() },
    /** the dark: a world seen from its other side */ uUmbra: { value: 0 }, uEmber: { value: new THREE.Vector3(1, 0.3, 0.1) }, /** larger: its own sky */ uCosK: { value: 0 }, uSkyC: { value: null as THREE.Texture | null },
    uSuck: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)) }, // hollows: x, y, reach, strength
  };

  constructor(frame: Frame, private type: THREE.TextureDataType) {
    this.target = rt(4, 4, type); this.target.texture.wrapS = this.target.texture.wrapT = THREE.MirroredRepeatWrapping;
    this.u.uSky.value = this.target.texture; this.tile = new TileSky(frame, this.u, type); this.u.uSkyT.value = this.tile.target.texture;
    this.neb = new Pass({ ...frame, ...this.u }, NOISE + LENS + /* glsl */ `
uniform float uFlow, uNeb, uMirror, uSeed, uOpenSky; uniform vec2 uSpan, uPan; uniform vec3 uLeft, uRight; uniform vec4 uLens;
void main(){
  vec2 q = (uv*2.-1.)*uSpan;
  vec2 d = q - uLens.xy;
  vec2 s = uLens.xy + lensInv(d, uLens.z) + uPan;
  float side0 = s.x;
  s.x *= uMirror;
  float t = uFlow*.012;
  vec2 p = s*vec2(.115,.185) + uSeed;
  // two rounds of domain warping: large folds, then filaments
  vec2 w1 = vec2(fbm(p + vec2(t, 3.1), 4), fbm(p + vec2(7.7, -t*.8), 4)) - .5;
  vec2 w2 = vec2(fbm(p*1.7 + w1*2.6 + vec2(1.3, t*1.4), 4), fbm(p*1.7 + w1*2.6 + vec2(-t, 9.2), 4)) - .5;
  float f = fbm(p*1.35 + w2*1.75 + w1, 6);
  float fil = 1. - abs(2.*fbm(p*3.1 + w2*3.4 + 5., 5) - 1.);
  float cloud = smoothstep(.33, .92, f + w2.x*.25);
  float veil = pow(fil, 5.) * smoothstep(.34, .66, f);
  // aurora: curtains hanging along a folded line
  float fold = s.y - 1.7 - 2.1*w1.y*2. - .7*sin(s.x*.42 + w1.x*7.);
  float ray = .55 + .45*vnoise(vec2(s.x*3.2 + w2.x*7., uFlow*.05 + s.y*.10));
  ray *= .6 + .4*vnoise(vec2(s.x*11. + w2.y*8., s.y*.16 - uFlow*.03));
  float curtain = exp(-max(fold,0.)*.62) * smoothstep(-.55, .12, fold) * ray;
  float side = smoothstep(-4.2, 4.2, side0 + w1.x*7. + w2.x*3.);
  vec3 base = mix(uLeft, uRight, side);
  vec3 alt = mix(uLeft.zyx*vec3(.4,.9,1.6)+vec3(0,.006,.02), uRight.xzy*vec3(.5,.35,1.)+uRight*.55, side);
  float dust = smoothstep(.30, .86, fbm(p*2.0 - w1*1.4 + 31., 4));   // dark lanes
  vec3 c = base * (cloud*cloud*1.25 + .035) + alt * veil * .85 + base * curtain * .60;
  c += base*cloud*veil*2.2;
  // grain of the gas: fine combed wisps along the folds
  float wisp = fbm(vec2(p.x*5.+w2.x*9., p.y*13.+w2.y*9.) + 3., 5); float comb = 1.-abs(2.*fbm(vec2(p.x*3.+w2.y*7., p.y*16.+w1.x*12.)+40., 4)-1.);
  c *= mix(.40, 1.35, smoothstep(.22,.78,wisp)) * (.78 + .55*pow(comb,4.));
  c *= 1. - .80*dust;
  // velvet: the middle of the field stays calm, a rest for the eye
  
  float outer = smoothstep(2.6, 6.8, length(q*vec2(.66,1.12))); c *= mix(mix(.30,.95,uOpenSky), mix(.92,1.15,uOpenSky), outer);
  float lum = dot(c, vec3(.3,.5,.2)); c *= .52*uNeb*lum/(lum+.030)/(1.+5.*lum);   // a toe: shadows stay velvet
  // light piles up at the edge of the hole
  float rr = length(d)/sqrt(uLens.z);
  c *= 1. + .9*uLens.w*exp(-sq((rr-1.)*2.6));
  o = vec4(max(c, 0.), 1.);
}`);

    // composite of the nebula, bicubic so that the low resolution never shows
    const back = sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 uv; void main(){ uv = aV*.5+.5; gl_Position = vec4(aV,0.,1.); }`, NOISE + RIPPLE + WARP + /* glsl */ `
in vec2 uv; uniform sampler2D uSky; uniform vec2 uSkyRes, uSpan; uniform float uDim, uVeil, uNight; uniform sampler2D uLight; uniform sampler2D uSkyT, uSkyC, uEcho; uniform float uTileK, uUmbra, uCosK; uniform vec2 uTileV; uniform vec4 uYou; uniform vec3 uEmber;
vec3 cub(sampler2D T, vec2 u){ vec2 S = vec2(textureSize(T,0)), p = u*S-.5, f = fract(p); p -= f; vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4.-6.*f*f+3.*f*f*f)/6., w3 = f*f*f/6., w2 = 1.-w0-w1-w3, g0 = w0+w1, g1 = w2+w3, a = (p+w1/g0-.5)/S, b = (p+w3/g1+1.5)/S; return ((texture(T,vec2(a.x,a.y))*g0.x+texture(T,vec2(b.x,a.y))*g1.x)*g0.y+(texture(T,vec2(a.x,b.y))*g0.x+texture(T,vec2(b.x,b.y))*g1.x)*g1.y).rgb; }
vec4 cubic(vec2 u){
  vec2 p = u*uSkyRes - .5, f = fract(p); p -= f;
  vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4.-6.*f*f+3.*f*f*f)/6., w3 = f*f*f/6., w2 = 1.-w0-w1-w3;
  vec2 g0 = w0+w1, g1 = w2+w3; vec2 a = (p + w1/g0 - .5)/uSkyRes, b = (p + w3/g1 + 1.5)/uSkyRes;
  return (texture(uSky,vec2(a.x,a.y))*g0.x + texture(uSky,vec2(b.x,a.y))*g1.x)*g0.y
       + (texture(uSky,vec2(a.x,b.y))*g0.x + texture(uSky,vec2(b.x,b.y))*g1.x)*g1.y;
}
void main(){ vec2 q = (uv*2.-1.)*uSpan; vec2 z = warpInv(q); float in_ = uTurn.w*smoothstep(uTurn.z*1.15, uTurn.z*.35, length(q-uTurn.xy)); o = vec4(cubic(uv + (z-q-ripple(q))/uSpan*.5).rgb*uDim*uVeil*(1.+5.*in_*in_), 1.);
  if (uNight > .001) { vec4 L = texture(uLight, uv); vec3 c = o.rgb; float g = dot(c, vec3(.3,.5,.2)); vec3 deep = vec3(.0009,.0018,.0058)*(.6+.8*uv.y) + c*vec3(.030,.040,.070); o.rgb = mix(c, deep + (c*3.1 + g*.9)*L.rgb + L.rgb*(.0100*L.a + .0105*max(L.b-.95,0.)), uNight); }
  if (uTileK > .001) {                                  // no edge: this tile and all the others; behind them smaller ones, and smaller ones behind those, slowly coming nearer
    vec2 zz = z-ripple(q); vec3 c = cub(uSkyT, zz/uTileV+.5); float f = fract(uTime*.022), n0 = mod(floor(uTime*.022),100.);
    for (int i = 0; i < 4; i++){ float dp = float(i)+1.-f, s = pow(1.8,dp), a = .10*dp, w = smoothstep(0.,1.1,dp)*smoothstep(4.,2.4,dp); mat2 R = mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 zl = R*(zz-uYou.xy*.10*dp)*s; vec3 haze = mix(vec3(1.),vec3(.42,.52,1.),smoothstep(.2,2.6,dp));
      c += (texture(uEcho, zl/uTileV+.5).rgb*.19*smoothstep(.7,1.9,dp)*uYou.w + texture(uSkyT, zl/uTileV+.5+.37*(float(i)+n0)).rgb*.25)*haze*w*pow(.62,dp); }
    o.rgb = mix(o.rgb, c*uDim*uVeil, uTileK); }
  if (uUmbra > .001) {                                  // the dark: here the night is warm and alive, and what used to be light is smoke in front of it. Round the light everything is bleached
    vec3 c = o.rgb; float g = dot(c, vec3(.34,.46,.20))/max(uDim,.05), sm = 1.-exp(-g*70.), hd = length(q-uYou.xy), w1 = fbm(z*.17+vec2(uTime*.012,3.),3), w2 = fbm(z*vec2(.22,.42)+w1*3.2+vec2(-uTime*.018,8.),3); vec3 ember = mix(vec3(.062,.0145,.0055), vec3(.022,.0045,.0080), smoothstep(-.6,1.1,(uv.y-.5)*1.6+.3*sin(q.x*.21+uTime*.02))); ember *= 1.+.10*sin(uTime*1.7);
    ember *= .16+2.6*pow(smoothstep(.24,.80,w2),1.6); vec3 k = ember*(1.1-1.0*sm) + vec3(.16,.050,.012)*pow(1.-abs(2.*w2-1.),14.)*smoothstep(.45,.75,w1)*.40 + vec3(.075,.022,.006)*sm*(1.-sm)*1.1; k = mix(k, vec3(.020,.030,.050)*(.35+1.5*sm), exp(-hd*hd*.10)*uYou.w); o.rgb = mix(c, k*uDim*uVeil, uUmbra); }
  if (uCosK > .001) o.rgb = mix(o.rgb, cub(uSkyC, uv+(z-q-ripple(q))/uSpan*.5)*uDim*uVeil, uCosK);
}`);
    back.blending = THREE.NoBlending; // it also clears the picture
    this.group.add(mesh(quadGeo(1), back, 0));

    const skyPoint = LENS + RIPPLE + INVERT + /* glsl */ `
uniform vec2 uSpan, uPan, uPole, uTileV; uniform vec4 uLens; uniform float uStars, uTrails, uDim, uVeil, uStarDim, uNight; uniform sampler2D uLight; uniform vec4 uBend[10], uSuck[4];
vec2 bend(vec2 s){ vec2 q = s - uPan; vec2 l = uLens.xy + lensFwd(q - uLens.xy, uLens.z);
  for (int i = 0; i < 10; i++){ vec4 b = uBend[i]; if (b.z <= .001) continue; vec2 d = nr(l - b.xy); b.xy = l-d; float w = exp(-dot(d,d)*.35); l = b.xy + mix(d, lensFwd(d, b.z), w); }
  for (int i = 0; i < 4; i++){ vec4 b = uSuck[i]; if (abs(b.w) < .002) continue; vec2 d = nr(l-b.xy); b.xy = l-d; float f = exp(-dot(d,d)/(b.z*b.z)), a = -1.9*b.w*f, c = cos(a), s = sin(a); l = b.xy + mat2(c,s,-s,c)*d/(1.+2.2*b.w*f); } l = invertBack(l, uTurn.w); return l + ripple(l); }
`;
    // stars
    this.stars = (mesh(quadGeo(2200), sceneMat(frame, this.u, NOISE + skyPoint + /* glsl */ `
in vec2 aV; out vec2 vP; out vec3 vC; uniform vec2 uPar;
void main(){
  vec4 h = h41(float(gl_InstanceID)*1.37 + 3.); vec4 g = h41(float(gl_InstanceID)*2.11 + 71.);
  vec2 s = (h.xy*2.-1.)*vec2(17., 11.) - uPar*(.15 + g.x*g.x);   // near ones slide more
  float mag = pow(h.z, 9.);
  vec2 q = bend(s);
  float tw = .75 + .25*sin(uTime*(.4+g.x*1.3) + g.y*40.);
  float size = (1.5 + 3.4*mag)*uPx;
  float cross_ = step(.985, h.z);
  vP = aV*(1.+cross_*5.); 
  vC = mix(mix(vec3(.45,1.,.85), vec3(.55,.62,1.), smoothstep(-5.,5.,s.x + (g.w-.5)*6.)), vec3(1.), g.z*.6) * (.05 + .13*h.w + 1.6*mag) * tw * uStars * uDim * uStarDim;
  if (uNight > .001) vC *= mix(1., clamp(textureLod(uLight, q/uSpan*.5+.5, 0.).a,0.,1.) + (h.z > .978 ? .30 : .035), uNight);
  vec2 off = aV*(1.+cross_*5.)*size;
  if (uLens.w > .01) { vec2 e = q-uLens.xy; float l = length(e), b = max(l-uLens.z/max(l,.05), .02), mt = clamp(l/b,1.,9.); e /= max(l,1e-4); vec2 tn = vec2(-e.y,e.x); off = e*aV.x*size + tn*aV.y*size*mt; vP = aV; vC *= mix(1., 1.9/sqrt(mt), smoothstep(1.02,1.6,mt)); }  // pulled into arcs round the dark sun
  gl_Position = vec4(q/uSpan + off/uHalf*.8, 0., 1.);
}`, /* glsl */ `
in vec2 vP; in vec3 vC; void main(){
  float r2 = dot(vP,vP); float c = exp(-r2*3.);
  c += .22*(exp(-abs(vP.y)*7.)*exp(-abs(vP.x)*.9)+exp(-abs(vP.x)*7.)*exp(-abs(vP.y)*.9))*step(1.5,1.5+r2);
  o = vec4(vC*c, 0.); }`), 1));

    this.tileStars = new TileStars(frame, this.u, skyPoint, 1);
    this.cosmos = new Cosmos(frame, this.u, skyPoint, 1.5, type); this.u.uSkyC.value = this.cosmos.target.texture;
    // star trails: long exposure round a pole outside the picture, bent by the core
    this.arcs = (mesh(stripGeo(72, 230), sceneMat(frame, this.u, NOISE + skyPoint + /* glsl */ `
in vec2 aV; out float vA; out vec3 vC; out float vD; flat out float vW;
uniform float uMirror;
vec2 at(float u, vec4 h){
  float R = mix(2., 25., sqrt(h.x));
  float len = mix(.10, .62, h.y*h.y);
  float a = h.z*TAU + uFlow*.010 + (u-.5)*len;
  return bend(uPole + R*vec2(cos(a), sin(a)));
}
void main(){
  vec4 h = h41(float(gl_InstanceID)*3.17 + 11.);
  float u = aV.x/71.;
  vec2 a = at(u-.008,h)/uSpan*uHalf, b = at(u,h)/uSpan*uHalf, c = at(u+.008,h)/uSpan*uHalf;
  vec2 t = normalize(c-a+1e-5); float w = max(.62*uPx*(.7+h.w*.6), .72); vW = w; vD = aV.y*(w*3.+1.);
  vA = smoothstep(0.,.55,u)*smoothstep(1.,.93,u);
  vec2 q = b/uHalf*uSpan;
  vC = mix(vec3(.10,.62,.52), vec3(.34,.24,1.), smoothstep(-6.,6.,q.x*uMirror*uMirror + (h.w-.5)*5.));
  if (uMirror < 0.) vC = mix(vC, vC.zyx*vec3(.9,.5,1.), .35);
  vC *= mix(.28, 1.05, smoothstep(2.5,7.5,length(q*vec2(.7,1.1))))*(.045 + .17*pow(h.w,5.))*uTrails*uDim*uVeil*uStarDim;
  gl_Position = vec4((b + vec2(-t.y,t.x)*vD)/uHalf, 0., 1.);
}`, /* glsl */ `in float vA; in vec3 vC; in float vD; flat in float vW; void main(){ float x = vD/vW; o = vec4(vC*vA*exp(-x*x), 0.); }`), 1)); this.group.add(this.stars, this.arcs, this.tileStars.mesh, this.cosmos.mesh);
  }

  resize(w: number, h: number): void {
    // height ~ 420 is plenty for clouds
    const k = Math.min(1, 440 / h);
    this.target.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
    this.u.uSkyRes.value.set(this.target.width, this.target.height);
  }
  update(r: THREE.WebGLRenderer): void { if (this.u.uTileK.value > 0.001) this.tile.update(r); if (this.u.uCosK.value > 0.001) this.cosmos.update(r); if (this.u.uTileK.value < 0.999 && this.u.uCosK.value < 0.999) this.neb.draw(r, this.target); }
}
