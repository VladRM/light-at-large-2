import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { Pass, mesh, quadGeo, rt, sceneMat, type Frame, type Uniforms } from '../../render/util';

/** One step of scale makes the sky so many times smaller; it has four layers of things, each RATIO times as large as the one before. */
const STEP = 20.6, RATIO = Math.pow(STEP, 0.25), LARGEST = 9;
const ZOOM = /* glsl */ `
uniform vec4 uCos;                                        // where it all shrinks to, how large you are, strength
const float RATIO = ${RATIO.toFixed(5)}, LARGEST = ${LARGEST.toFixed(1)};
float shift(float g){ return mod(g,24.)*17.31+3.7; }
`;
/** Larger: a sky without a largest or a smallest thing. Six worlds, and after the last one the first. */
export class Cosmos {
  readonly target: THREE.WebGLRenderTarget; readonly mesh: THREE.Mesh; private pass: Pass; readonly u = { uCos: { value: new THREE.Vector4(0, 0, 0, 0) }, /** where it has to be quiet: x, y, how far, how much */ uCalm: { value: [new THREE.Vector4(), new THREE.Vector4()] } };
  constructor(frame: Frame, sky: Uniforms, bend: string, order: number, type: THREE.TextureDataType) {
    this.target = rt(4, 4, type);
    this.pass = new Pass({ ...frame, ...this.u, uSpan: sky.uSpan! }, NOISE + ZOOM + /* glsl */ `
uniform vec2 uSpan; uniform float uTime; uniform vec4 uCalm[2];
float zn(vec2 p, float s){ float G = uCos.z*4., f = fract(G), g = floor(G), a = 0., n = 0.; for (int j = 0; j < 6; j++){ float ph = f+float(j), w = smoothstep(0.,1.,ph)*smoothstep(6.,4.6,ph)*pow(s > 200. ? .42 : .60,ph); a += w*vnoise(p*pow(RATIO,ph)*.62+shift(g-float(j))+s); n += w; } return a/n; }
// the same with forms as large as the picture: from about 13 units down
float zl(vec2 p, float s){ float G = uCos.z*4., f = fract(G), g = floor(G), a = 0., n = 0.; for (int j = 0; j < 7; j++){ float ph = f+float(j), w = smoothstep(0.,1.,ph)*smoothstep(7.,5.4,ph)*pow(.52,ph); a += w*vnoise(p*pow(RATIO,ph)*.076+shift(g-float(j))*1.31+s); n += w; } return a/n; }
// a cloud: one or two great soft forms (x) and the long threads in them (y); z: which side of it
vec3 cloud(vec2 p, float s){ float a = zl(p,s), b = zl(p.yx+31.,s+40.); vec2 W = (vec2(a,b)-.5)*9., t = mat2(.88,-.47,.47,.88)*(p+W); float form = smoothstep(.50,.80,zl(p*.8+W*.7,s+80.)), th = 1.-abs(2.*zl(vec2(t.x*.55,t.y*2.1)+W*.8,s+120.)-1.); return vec3(form, pow(th,7.), b); }
float web(vec2 p, out float knot){ float G = uCos.z*4., f = fract(G), g = floor(G), s = 0.; knot = 0.;
  for (int j = 0; j < 4; j++){ float ph = f+float(j), w = smoothstep(0.,1.,ph)*smoothstep(4.,2.6,ph); vec2 q = p/LARGEST*pow(RATIO,ph)*1.7+shift(g-float(j)); q += .30*(vec2(vnoise(q*1.7),vnoise(q*1.7+9.))-.5); vec2 c = floor(q); float a = 9., b = 9., e = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 o_ = c+vec2(x,y), d = o_+.12+.76*h22(o_)-q; float l = dot(d,d); if (l < a) { e = b; b = a; a = l; } else if (l < b) { e = b; b = l; } else e = min(e,l); }
    a = sqrt(a); b = sqrt(b); e = sqrt(e); float fil = exp(-(b-a)*(11.-1.2*ph)), kn = exp(-(e-a)*7.); float st = smoothstep(.40,.86,vnoise(q*.62+41.)), near = exp(-.75*max(ph-.6,0.)); s += w*fil*fil*(.10+2.3*st*st)*(.10+.90*near); knot += w*kn*kn*st*near; } return s; }
vec3 world(float n, vec2 q, float f1, float f2){
  float rd = 1.-abs(2.*f2-1.);
  if (n < .5) {                                         // dust in a sunbeam
    vec2 L = q-vec2(-9.5,8.); float a = atan(L.y,L.x), sh = vnoise(vec2(a*13.,uTime*.03))*.6+vnoise(vec2(a*31.,uTime*.05+7.))*.4, fall = exp(-length(L)*.085), cone = exp(-sq((a+.72)/.42)); return vec3(1.,.56,.22)*(.013+.40*pow(sh,2.2)*cone*fall)*(.45+1.1*f1) + vec3(.016,.010,.012); }
  if (n < 1.5) {                                        // a stone: the haze of a land in the evening
    vec3 c = mix(vec3(.115,.046,.026), vec3(.016,.030,.052), smoothstep(-2.6,5.4,q.y+f1*2.)); c *= .55+.75*f1; for (int k = 0; k < 3; k++){ float fk = float(k), h = -.9-1.35*fk+(zn(vec2(q.x*.45,fk*5.),fk*31.)-.5)*(3.4-.5*fk); float m = smoothstep(.10+.05*fk,-.10,q.y-h); c = mix(c, mix(vec3(.052,.034,.036),vec3(.010,.011,.017),fk*.5)*(1.+.45*exp(-max(h-q.y,0.)*.8)), m); } return c; }
  if (n < 2.5) return vec3(.0035,.0055,.012) + vec3(.050,.085,.150)*smoothstep(.42,.86,f1)*smoothstep(.40,.72,f2)*.36;
  if (n < 3.5) { vec3 c = cloud(q-uCos.xy,11.); return vec3(.0030,.0034,.0062) + mix(vec3(.112,.030,.080),vec3(.020,.078,.100),smoothstep(.38,.62,c.z))*(c.x*c.x*.36+c.x*c.y*.62) + vec3(.16,.10,.065)*c.x*c.x*c.y*.30; }
  if (n < 4.5) { vec3 c = cloud(q-uCos.xy,211.); return vec3(.0026,.0036,.0095) + vec3(.046,.036,.088)*(c.x*c.x*.24+c.x*c.y*.34); }
  float kn, V = smoothstep(.40,.70,zl(q-uCos.xy,411.)), w = web(q-uCos.xy+(vec2(zl(q-uCos.xy,431.),zl(q-uCos.xy,471.))-.5)*3.4,kn), calm = 1.; for (int i = 0; i < 2; i++){ vec4 h = uCalm[i]; calm *= 1.-h.w*smoothstep(h.z+4.2,h.z,length(q-h.xy)); }
  return vec3(.0030,.0027,.0085) + (vec3(.115,.085,.300)*w*(.055+.62*V*V) + vec3(.95,.60,.62)*kn*V*.42)*calm + vec3(.030,.014,.055)*V*.30*calm;
}
void main(){
  vec2 q = (uv*2.-1.)*uSpan, p = q-uCos.xy; float d = uCos.z, n = floor(d), k = smoothstep(.58,.96,d-n), f2 = zn(p,257.), f1 = zn(p+vec2(f2,-f2)*1.3,300.);
  vec3 c = k < .999 ? world(mod(n,6.),q-uCos.xy*.0,f1,f2)*(1.-k) : vec3(0.); if (k > .001) c += world(mod(n+1.,6.),q,f1,f2)*k; o = vec4(max(c,0.),1.);
}`);
    const N = [[9, 6], [15, 10], [28, 17], [57, 32]] as const, tot = N.reduce((a, [x, y]) => a + x * y, 0); let at = 0; const pick = N.map(([x, y], j) => { const s = `${j ? 'else ' : ''}if (id < ${at + x * y}) { j = ${j}; id -= ${at}; nx = ${x}; }`; at += x * y; return s; }).join(' ');
    this.mesh = mesh(quadGeo(tot), sceneMat(frame, { ...sky, ...this.u }, NOISE + bend + ZOOM + /* glsl */ `
in vec2 aV; out vec2 vP; flat out vec4 vH, vK; flat out float vS; uniform vec2 uPar;                  // K: kind, strength, soft
void main(){
  int id = gl_InstanceID, j = 0, nx = 1; ${pick}
  float G = uCos.z*4., ph = fract(G)+float(j), g = floor(G)-float(j), a = LARGEST*pow(RATIO,-ph), kind = mod(floor((g+2.)/4.),6.), w = smoothstep(.05,1.,ph)*smoothstep(4.,2.7,ph)*uCos.w; vec2 B = uCos.xy-uPar*(2.4-.5*ph), c0 = floor((-uSpan-B)/a)-0., c = c0+vec2(id%nx,id/nx);
  vec4 h = h41(dot(mod(c,512.),vec2(1.,57.31))+shift(g)*7.7), m = h41(h.x*91.7+h.y*37.1+2.); float some = kind < .5 ? .85 : kind < 1.5 ? (m.x > .74 ? .95 : .60) : kind < 2.5 ? (m.x > .74 ? .40 : .20) : kind < 3.5 ? .46 : kind < 4.5 ? .62 : .50; some *= 1.-.16*ph;
  float s = kind < .5 ? mix(.012,.060,m.x*m.x) : kind < 2.5 ? (m.x > .74 ? mix(.24,.42,(m.x-.74)*3.8) : mix(.016,kind < 1.5 ? .066 : .042,m.x*m.x*1.8)) : kind < 3.5 ? mix(.10,.34,m.x*m.x*m.x) : kind < 4.5 ? mix(.08,.26,m.x) : mix(.05,.16,m.x); s *= a; if (kind > .5 && kind < 2.5) w *= 1.-smoothstep(.065,.095,s)*(1.-smoothstep(1.05,1.5,s));
  if (m.y > some || w < .004) { gl_Position = vec4(2.,2.,2.,1.); return; }
  float big = kind > 1.5 && kind < 2.5 ? 2.3 : 1.15; s = max(s, 1.6*uUnit); vS = s/uUnit; vH = vec4(h.zw,m.zw); vK = vec4(kind, w, ph, 0.); vP = aV*big; vec2 x = bend((c+.02+.96*h.xy)*a+B); gl_Position = vec4((x+vP*s)/uSpan,0.,1.);
}`, NOISE + /* glsl */ `
in vec2 vP; flat in vec4 vH, vK; flat in float vS; uniform float uDim;
void main(){
  float kind = vK.x, w = vK.y*uDim, r = length(vP), aa = 1.4/vS, A = 0.; vec3 C = vec3(0.); vec2 L = normalize(vec2(-.62,.70)), p = vP;
  if (kind < .5) { float tw = .72+.28*sin(uTime*(.5+vH.y)+vH.x*40.), big = smoothstep(5.,16.,vS); C = mix(vec3(1.,.66,.30),vec3(1.,.86,.62),vH.z)*tw*mix(exp(-r*r*4.)*.62, smoothstep(1.,1.-max(aa,.10),r)*(.045+.075*r*r*r*r), big); }
  else if (kind < 1.5) { float an = atan(p.y,p.x), R = .80+.15*sin(an*2.+vH.x*6.3)+.07*sin(an*3.+vH.y*9.)+.05*sin(an*5.+vH.z*20.), d = r/R; if (d > 1.) discard; vec2 e = p/R; float z = sqrt(1.-d*d), t = fbm(p*2.6+vH.xy*40.,4); vec3 n = normalize(vec3(e+(vec2(vnoise(p*4.+vH.x*50.),vnoise(p*4.+90.))-.5)*.7,z)); float l = max(dot(n,normalize(vec3(L,.45))),0.);
    C = mix(vec3(.20,.13,.090),vec3(.12,.13,.15),vH.w)*(l*l*.62+.035)*(.55+.9*t); A = smoothstep(1.,1.-aa*1.4-.05,d); float far = smoothstep(.6,1.1,vS*uUnit); A = mix(A, smoothstep(1.,.55,d)*.85, far)*(.30+.70*smoothstep(.0,.45,l)); C *= A*mix(1.5,1.0,far); }
  else if (kind < 2.5) { float an = vH.x*6.283, ti = .22+.3*vH.y; vec2 q = mat2(cos(an),-sin(an),sin(an),cos(an))*p; float hasR = step(.62,vH.z); if (r < 1.) { float z = sqrt(1.-r*r); vec3 n = vec3(p,z); float l = smoothstep(-.25,1.,dot(n,normalize(vec3(L,.10)))), la = q.y/ti*.12+q.y, t = vH.w > .5 ? fbm(vec2(q.x*.9/(z+.5),la*7.)+vH.xy*30.,3) : fbm(p/(z+.6)*2.6+vH.xy*30.,4);
      vec3 col = mix(mix(vec3(.30,.20,.13),vec3(.13,.20,.31),smoothstep(.2,.8,vH.y)),vec3(.27,.25,.23),step(vH.w,.5)*.8); C = col*l*l*(.35+1.1*t)*.80; float far = smoothstep(.6,1.1,vS*uUnit); A = mix(smoothstep(1.,1.-aa*1.5-.02,r), smoothstep(1.,.80,r)*.80, far)*smoothstep(.02,.40,l); C *= A*mix(.70,.42,far); }
    if (hasR > .5) { float rr = length(vec2(q.x,q.y/ti)), b = smoothstep(1.32,1.38,rr)*smoothstep(2.15,2.05,rr)*(.35+.65*vnoise(vec2(rr*17.,vH.x*30.)))*(1.-.7*smoothstep(.03,.0,abs(rr-1.78))); float front = step(q.y,0.); b *= max(front, 1.-A); C = C*(1.-.6*b)+vec3(.25,.21,.17)*b*.34*mix(.8,.40,smoothstep(.6,1.1,vS*uUnit)); A = max(A,b*.40); } }
  else if (kind < 3.5) { vec3 col = mix(mix(vec3(.50,.66,1.),vec3(1.,.93,.80),smoothstep(.15,.6,vH.x)),vec3(1.,.52,.24),smoothstep(.7,.98,vH.x)); float tw = .85+.15*sin(uTime*(.6+vH.y)+vH.z*40.), R = r*vS; C = col*tw*(exp(-R*R*.16)*1.5+exp(-r*r*16.)*.11+exp(-r*4.5)*.045) + col*tw*(exp(-abs(p.y)*vS*.8)*exp(-abs(p.x)*7.)+exp(-abs(p.x)*vS*.8)*exp(-abs(p.y)*7.))*.16*step(9.,vS); C *= smoothstep(1.15,.7,r)*.72; }
  else if (kind < 4.5) { float an = vH.x*6.283, ti = .30+.70*vH.y; vec2 q = mat2(cos(an),-sin(an),sin(an),cos(an))*p; q.y /= ti; float R = length(q); if (R > 1.1) discard; float th = atan(q.y,q.x)*(vH.z > .5 ? 1. : -1.)+uTime*.012, arm = .5+.5*cos(2.*(th-3.1*log(R+.07))), n = fbm(q*5.+vH.zw*30.,3); vec3 blue = mix(vec3(.34,.48,1.),vec3(.72,.42,.95),vH.w);
    C = blue*exp(-R*3.1)*(.10+1.25*pow(arm,2.4)*(.35+1.2*n))*.34 + vec3(1.,.74,.46)*(exp(-R*R*70.)*.62+exp(-R*9.)*.22); C *= smoothstep(1.05,.55,R)*mix(1.,.8,ti); }
  else { float tw = .85+.15*sin(uTime*.7+vH.x*40.); C = mix(vec3(.75,.50,1.),vec3(1.,.70,.60),vH.y)*tw*(exp(-r*r*60.)*.42+exp(-r*5.)*.085); vec2 g = p*7., c = floor(g); vec4 h = h41(dot(c,vec2(1.,37.))+vH.z*99.); vec2 f = fract(g)-.2-.6*h.xy; C += vec3(.75,.65,1.)*exp(-dot(f,f)*max(60.,vS*.4))*step(.45,h.z)*h.w*exp(-r*2.6)*.55*step(14.,vS); C *= smoothstep(1.15,.6,r); }
  o = vec4(C*w, A*w);
}`), order); this.mesh.visible = false;
  }
  resize(w: number, h: number): void { const H = Math.min(480, h); this.target.setSize(Math.max(2, Math.round((w / h) * H)), H); }
  /** you are so large now (0..6 and round again); everything shrinks to `x, y` */
  set(x: number, y: number, size: number, k: number): void { this.u.uCos.value.set(x, y, ((size % 6) + 6) % 6, k); this.mesh.visible = k > 0.003; }
  update(r: THREE.WebGLRenderer): void { this.pass.draw(r, this.target); }
}
export const COSMOS_STEP = STEP;
