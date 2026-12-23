import * as THREE from 'three';
import { NOISE } from '../../render/glsl';
import { mesh, quadGeo, sceneMat, type Frame, type Uniforms } from '../../render/util';
import { Batch, RINGNOISE, type RGB } from './batch';
import type { Strand } from './Filament';

/** Larger: what everything looks like depends on how large you are. 0 dust, 1 stone, 2 moon, 3 star, 4 galaxy, 5 everything. Only used in that level. */
export const TINTS: readonly RGB[] = [[1, 0.74, 0.42], [1, 0.56, 0.28], [0.78, 0.88, 1.05], [1, 0.55, 0.16], [0.55, 0.62, 1.25], [0.86, 0.58, 1.2]];
/** how wide the hair of light in the middle of your line is */
export const WIDE = [0.72, 1.0, 0.86, 1.35, 0.8, 1.15] as const;

const TOOLS = NOISE + RINGNOISE + /* glsl */ `
mat2 rt2(float a){ float c = cos(a), s = sin(a); return mat2(c,-s,s,c); }
// a broken stone: N flat sides; x: how far outside, y: which side, z: how clearly
vec3 stone(vec2 p, float sd, int N){ float a = -9., b = -9., id = 0.; for (int i = 0; i < N; i++){ vec4 h = h41(sd*61.+float(i)*7.3); float an = (float(i)+.62*(h.x-.5))/float(N)*TAU; float d = dot(p,vec2(cos(an),sin(an)))-(.86+.20*h.y); if (d > a) { b = a; a = d; id = float(i); } else if (d > b) b = d; } return vec3(a,id,a-b); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 u = p-a, v = b-a; return length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.)); }
// craters: how the ground tilts
vec2 craters(vec2 q, float k, float s, out float deep){ vec2 g = q*k, c = floor(g), t = vec2(0.); deep = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 o_ = c+vec2(x,y); vec4 h = h41(dot(o_,vec2(1.,57.3))+s*31.); if (h.z < .38) continue; vec2 d = g-o_-.15-.7*h.xy; float R = .16+.34*h.w*h.w, l = length(d)/R; t += d/R*(ln(l-.86,.20)*1.0-.55*smoothstep(.85,.4,l)); deep += smoothstep(1.,.7,l)*.5-ln(l-1.02,.13)*.45; } return t; }
`;

/** Those who hunt you: black, with a rim of cold light, each made of what there is at this size. The large ones too. */
export class Kin {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  constructor(frame: Frame, shared: Uniforms, order: number) {
    const g = quadGeo(120); this.b = new Batch(g, ['iA', 'iB', 'iC', 'iD', 'iE', 'iF'], 120);   // A: x y r seed  B: to you, held, near  C: hue, show  D: turn, tell, stun, form  E: way, speed, born  F: swift, lean, ember, dazed: how much of it is left
    this.mesh = mesh(g, sceneMat(frame, { uFear: shared.uFear!, uClear: shared.uClear! }, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC, iD, iE, iF; out vec2 p; flat out vec4 vA, vB, vC, vD, vE, vF;
void main(){ p = aV*(1.7+1.0/iA.z); vA = iA; vB = iB; vC = iC; vD = iD; vE = iE; vF = iF; gl_Position = uVP*vec4(iA.xy+p*iA.z,0.,1.); gl_Position.z = 0.; }`, TOOLS + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC, vD, vE, vF; uniform float uFear, uClear;
void main(){
  float R = vA.z, sd = vA.w, px = uUnit/uPx, held = vB.z, near = vB.w, form = vD.w, turn = vD.x, stun = vD.z, born = vE.w, r = length(p), E = 1.7+1.0/R; if (r > E) discard;
  vec2 e = p/max(r,1e-3), v = vE.xy, q = vec2(dot(p,vec2(-v.y,v.x)),dot(p,v)); q = mix(q, vec2(q.x*1.30,q.y*.80), vF.x); if (vF.x > .5) { r = length(q); } float a = atan(p.y,p.x), aq = atan(q.y,q.x), fine = smoothstep(9.,40.,R/px);
  float l = .5+.5*dot(e,vB.xy), lit = .24+1.35*l*l*l; vec3 cold = vec3(.48,.72,1.), ink = mix(mix(mix(cold,vC.rgb,.10),vec3(.42,.46,.52),stun*.8),vC.rgb*1.35,held), C = vec3(0.), I = vec3(0.); float d = r-1., extra = 0., glow = 1.;
  float fear = uFear*(.62+.38*near); lit = mix(lit,.95+.4*l,.85*held); lit = mix(lit,max(lit,.55),uClear); vec3 L = normalize(vec3(vB.xy*.95,-.42));
  if (form < .5) {                                      // a mite: a black grain on eight legs which never keep still
    d = length(q*vec2(1.08+.10*q.y,.97))-1.+.030*sin(aq*3.+sd*30.)+.015*sin(aq*5.-sd*70.); vec2 u = vec2(abs(q.x),q.y); float s = q.x > 0. ? 0. : 1.7; for (int i = 0; i < 4; i++){ float fi = float(i), b = 1.15-.66*fi+.13*sin(uTime*(7.+3.*vE.z)+fi*2.3+s+sd*40.), k = b+(fi < 1.5 ? .42 : -.42); vec2 A = .90*vec2(cos(b),sin(b)), B = 1.30*vec2(cos(b),sin(b))+vec2(0.,.02), D = B+.42*vec2(cos(k),sin(k)); float w = min(seg(u,A,B),seg(u,B,D)); extra += ln(w,max(px/R*.9,.034))*smoothstep(1.85,1.05,r); }
    extra *= .62; float hr = wn(aq/TAU*40.+20.+r*1.5,r*2.2+sd*9.,40.); I = ink*pow(hr,3.)*.16*smoothstep(.25,1.,r)*(.3+lit);
  } else if (form < 1.5) {                              // a shard: flat black sides, one after the other catching the light
    vec2 u = rt2(turn*3.)*q; vec3 s = stone(u,sd,7); d = s.x; float an = (s.y+.62*(h41(sd*61.+s.y*7.3).x-.5))/7.*TAU; vec2 n = vec2(cos(an),sin(an))*rt2(turn*3.); float f = max(dot(n,vec2(dot(vB.xy,vec2(-v.y,v.x)),dot(vB.xy,v))),0.), top = smoothstep(-.42,-.46,d+.10*(h11(s.y+sd*9.)-.5));
    float grit = .6+.8*fbm(u*3.4+sd*30.,3); I = ink*mix((.010+.13*f*f)*grit,.010*grit,top) + ink*(ln(s.z,max(px/R,.022))*(1.-top)*.24+ln(d+.44,max(px/R,.02))*.16)*(.35+lit); lit = mix(lit,.20+1.6*f*f,.55*(1.-held)); glow = .7;
  } else if (form < 2.5) {                              // a dark moon: a thin crescent, and the ground just seen
    float z = sqrt(max(1.-r*r,0.)), dp; vec2 u = rt2(turn)*q/(.62+.55*z)+sd*31.; vec2 t = craters(u,R > .6 ? 2.6 : 1.7,sd,dp); t = t*rt2(turn); vec3 n = normalize(vec3(p+t*.42*z,z+.05)); float c = max(dot(n,L),0.); I = mix(ink,vec3(.85,.93,1.),.4)*(c*c*1.25+pow(c,.7)*.03)*(.8-.35*dp) + ink*.009*(1.-dp)*z; glow = .45;
  } else if (form < 3.5) {                              // a dark star: an eclipse; its corona stands out in long streamers
    float n1 = wn((a+PI)/TAU*13.,sd*40.+uTime*.16,13.), n2 = wn((a+PI)/TAU*37.,sd*70.-uTime*.24,37.), st = pow(n1,2.2)*1.3+.35*n2*n2, o_ = max(d,0.); extra = (exp(-o_*(6.2-3.6*n1))*st*.42+exp(-o_*9.)*.20);
    for (int i = 0; i < 2; i++){ float b = sd*17.+float(i)*2.4+turn*.6; vec2 c = vec2(cos(b),sin(b)), y = p-c*1.0; float w = length(vec2(dot(y,c)*.85,dot(y,vec2(-c.y,c.x))*1.25)); extra += ln(w-.24-.03*sin(uTime*.9+sd*20.+b),max(px/R,.030))*step(1.,r)*.55; }
    extra *= .45+.75*lit; float z = sqrt(max(1.-r*r,0.)); vec2 u = q/(.6+.6*z)*4.+sd*20.; float g = 1.-abs(2.*fbm(u+uTime*.05,3)-1.); I = ink*pow(g,9.)*.13*z; glow = .8;
  } else if (form < 4.5) {                              // a dark galaxy: a black wheel, two cold arms winding into a dim bar (no ring in the middle: that would be an eye)
    float way = sd > .5 ? 1. : -1.; vec2 u = p; float lr = log(max(r,.05)), ph = way*a+3.1*lr*-1.+turn*7.+sd*20., arm = pow(.5+.5*cos(2.*ph),7.), arm2 = pow(.5+.5*cos(2.*ph+2.2),12.), n = .55+.9*fbm(p*4.+sd*40.,3); vec2 g = p*9.+sd*50., c = floor(g); vec4 h = h41(dot(c,vec2(1.,43.))); vec2 f = fract(g)-.2-.6*h.xy; float dots = exp(-dot(f,f)*60.)*step(.55,h.z);
    float inw = smoothstep(.03,.30,r), sh = inw*smoothstep(1.50,.85,r); extra = (arm*.85+arm2*.22)*sh*n*(.55+.6*lit)*smoothstep(.95,1.05,r)*.8; I = ink*((arm*.42+arm2*.12)*sh*n*(.5+.6*lit)+dots*(.08+.5*arm)*sh*fine) + ink*exp(-dot(rt2(turn*3.5*way+sd*10.)*p*vec2(4.2,11.),rt2(turn*3.5*way+sd*10.)*p*vec2(4.2,11.)))*(.35+.3*lit); glow = .55; float big = 1.-.45*smoothstep(.45,.9,R); I *= big; extra *= big;
  } else {                                              // a knot in the web: everything hangs on it, and all the small galaxies are inside
    d += .05*(wn((a+PI)/TAU*9.,sd*20.+uTime*.2,9.)-.5); float o_ = max(d,0.); for (int i = 0; i < 7; i++){ vec4 h = h41(float(i)*3.1+sd*50.); float b = (float(i)+.7*h.x)/7.*TAU+.05*sin(uTime*.5+h.y*9.), y = abs(sin(a-b))*r, on = step(0.,cos(a-b)); y = abs(sin(a-b)*r+.10*sin(r*5.+h.z*20.)*smoothstep(1.,1.5,r)); extra += (ln(y,max(px/R*.9,.030*(1.4-min(o_,1.))))*.75+exp(-y*13.)*.14)*on*exp(-o_*1.9)*step(1.,r)*(.4+.8*h.w); }
    vec3 vi = mix(ink,vec3(.72,.52,1.2),.45*(1.-held)); float z = sqrt(max(1.-r*r,0.)); if (r < 1.) { vec2 u = rt2(turn)*p/(.62+.6*z); vec2 g = u*3.1+sd*40., w1 = g+.5*vec2(vnoise(g*1.4),vnoise(g*1.4+9.)); float A_ = 9., B_ = 9.; vec2 c = floor(w1); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 y_ = c+vec2(x,y)+.1+.8*h22(c+vec2(x,y))-w1; float m = dot(y_,y_); if (m < A_) { B_ = A_; A_ = m; } else B_ = min(B_,m); } float f = exp(-(sqrt(B_)-sqrt(A_))*13.); I = vi*f*(.10+.22*vnoise(g*.9+5.))*z*mix(.6,1.,fine); vec2 k = u*5.+sd*9., kc = floor(k); vec4 h = h41(dot(kc,vec2(1.,37.))); vec2 y = rt2(h.x*6.)*(fract(k)-.25-.5*h.yz); I += mix(vec3(1.,.74,.5),vec3(.6,.72,1.2),h.w)*exp(-dot(y*vec2(1.,2.2),y*vec2(1.,2.2))*90.)*.8*step(.5,h.w)*z*fine; }
    ink = mix(ink,vi,.5); glow = .5;
  }
  float D = d*R+(1.-born)*(1.-born)*.22, o_ = max(D,0.), cover = smoothstep(px,-px,D), w = max(px*1.05,.0065+.0085*lit*(1.+.25*held)+.003*smoothstep(.4,1.2,R));
  float rim = ln(D,w)*(1.55+.9*near)*lit*(1.-.55*stun); if (stun > .01) rim *= .45+.55*smoothstep(.35,.65,vnoise(vec2(a*3.,uTime*9.)));
  float dash = smoothstep(.22,.50,abs(fract(a/TAU*9.+uTime*.35)-.5)*2.); rim *= mix(1.,.18+.95*dash,fear*(1.-held)); ink = mix(ink,vec3(.86,.83,.86),fear*.85*(1.-held)); ink = mix(ink,mix(vec3(1.,.62,.30),vec3(1.,.20,.08),vF.y),vF.y*.75*(1.-held));
  float str = wn((a+PI)/TAU*26.,sd*40.+uTime*.25,26.), halo = exp(-o_*7.)*(.05+.12*str*str+.09*near)*glow*(.35+.8*lit)*(1.+.6*held)*(1.-.8*fear), edge = smoothstep(E,E*.62,length(p));
  C = I*cover*(1.-.6*stun)*(1.+.6*held) + ink*(rim+halo*(1.-cover)+extra*(1.-.7*stun)*(1.-.6*fear)*(1.+.5*held)*(1.-cover)) + vec3(1.,.97,.92)*ln(D,w*.45)*(held*1.1+pow(l,6.)*.9*(1.-stun));
  if (vF.w > 0.) {                                      // dazed: its cold light is out, it has cracked, warmth shows through; round it runs the way you should go, for as long as there is time
    float z = smoothstep(0.,.10,vF.w), fl = .82+.18*sin(uTime*11.+sd*9.); vec3 gold = mix(vec3(1.,.62,.22),vC.rgb*1.2,held*.7), pale = vec3(1.,.90,.70); vec2 g = p*1.9+sd*23., w1 = g+.35*vec2(vnoise(g*2.3),vnoise(g*2.3+9.)), c = floor(w1); float A_ = 9., B_ = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 u = c+vec2(x,y)+.1+.8*h22(c+vec2(x,y))-w1; float m = dot(u,u); if (m < A_) { B_ = A_; A_ = m; } else B_ = min(B_,m); }
    float cr = sqrt(B_)-sqrt(A_), dk = smoothstep(.15,1.,r); vec3 K = I*mix(vec3(1.),gold*2.4,.6)*1.1*cover + (gold*exp(-cr*22.)*1.0+pale*exp(-cr*60.)*1.3)*(.35+.75*dk)*cover*fl + gold*.012*cover + (gold*ln(D,w*1.3)*1.5+pale*ln(D,w*.5)*.6)*fl + gold*exp(-o_*5.)*.16*(1.-cover);
    float Q = 1.20*R+.09, y = length(p)*R-Q, N = max(floor(Q*TAU/.30),12.), an = fract(atan(p.x,p.y)/TAU+1.), on = smoothstep(vF.w+.004,vF.w-.004,an), ce = fract(an*N-uTime*2.4+abs(y)*2.2)-.5; float da = smoothstep(.34,.24,abs(ce))*smoothstep(.050+px,.050-px,abs(y)); K += mix(gold,pale,.35)*da*(.16+2.1*on) + gold*exp(-abs(y)*13.)*.10; C = mix(C,K,z); }
  if (vF.z > 0.) C += (vC.rgb*exp(-r*r*26.)+vec3(1.,.95,.9)*exp(-r*r*120.)*.5)*vF.z*cover*(.78+.22*sin(uTime*2.6+sd*60.));
  C += vec3(1.,.36,.10)*ln(D,w*1.7)*vD.y*1.9*(1.-.85*fear); float k = vC.w*smoothstep(0.,.6,born); o = vec4(C*edge*k, max(cover*(1.-.62*fear),(.66*exp(-o_*5.5)+min(extra,1.)*.25)*edge*(1.-.8*fear))*k);
}`), order);
  }
}

/** What is so small that it is yours in passing: the things you were one size ago, warm and lit. And everybody on your line stays what he was when you took him. */
export class Grains {
  readonly mesh: THREE.Mesh; readonly b: Batch;
  constructor(frame: Frame, order: number) {
    const g = quadGeo(420); this.b = new Batch(g, ['iA', 'iB', 'iC'], 420);                        // A: x y r form  B: colour, strength  C: seed, flare, loose 1 / on the line 0, -
    this.mesh = mesh(g, sceneMat(frame, {}, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC; out vec2 p; flat out vec4 vA, vB, vC;
void main(){ p = aV*(4.+5.*iC.y); vA = iA; vB = iB; vC = iC; gl_Position = uVP*vec4(iA.xy+p*iA.z,0.,1.); gl_Position.z = 0.; }`, TOOLS + /* glsl */ `
in vec2 p; flat in vec4 vA, vB, vC; const vec3 HOT = vec3(1.,.96,.90);
void main(){
  float r = length(p), px = uUnit/uPx/vA.z, sd = vC.x, form = vA.w, A = 0., win = smoothstep(4.+5.*vC.y,1.8,r), t = uTime; if (r > 4.+5.*vC.y) discard; vec3 c = vB.rgb, h = mix(c,HOT,.45), C = c*(exp(-r*1.15)*.30+exp(-r*r*.8)*.12)*win; vec2 q = rt2(sd*50.+t*(sd-.5)*.8)*p;
  if (form < .5) { float f = 0.; for (int i = 0; i < 3; i++){ float b = float(i)*1.05+sd*9.; vec2 u = rt2(b)*q; f += ln(u.y-.16*u.x*u.x*(float(i)-1.),max(px*.8,.075))*smoothstep(1.75,.6,abs(u.x)); } C += h*exp(-r*r*2.6)*2.6 + c*f*.85; A = .7*exp(-r*r*1.2); }
  else if (form < 1.5) { vec3 s = stone(q,sd,6); float an = s.y/6.*TAU; vec2 n = vec2(cos(an),sin(an))*rt2(sd*50.+t*(sd-.5)*.8); float in_ = smoothstep(px,-px,s.x), f = .5+.5*dot(n,vec2(-.6,.8)), top = smoothstep(-.40,-.48,s.x); C = C*(1.-in_)+(c*mix(.30+1.5*f*f,1.05,top)+HOT*(ln(s.x+.05,max(px,.10))*1.5*f*f+ln(s.z,max(px*.8,.06))*.35*(1.-top)))*in_; A = in_; }
  else if (form < 2.5) { float z = sqrt(max(1.-r*r,0.)), in_ = smoothstep(1.+px,1.-px,r), dp; vec2 k = craters(q*.9/(.6+.5*z)+sd*30.,1.6,sd,dp); vec3 n = normalize(vec3(p+k*.25*z,z)); float f = max(dot(n,normalize(vec3(-.72,.60,.34))),0.); C = C*(1.-in_)+(mix(c,HOT,.30)*(f*2.3*(1.-.35*dp))+c*(.16+.50*ln(r-.95,max(px,.10))))*in_; A = in_; }
  else if (form < 3.5) { float tw = .85+.15*sin(t*(2.+3.*sd)+sd*60.), w = px*.7+.085, cr = exp(-abs(p.x)/w)*exp(-abs(p.y)*1.15)+exp(-abs(p.y)/w)*exp(-abs(p.x)*1.15); C += (HOT*exp(-r*r*2.4)*3.6+c*exp(-r*r*.7)*1.1+h*cr*1.1*win)*tw; A = .8*exp(-r*r); }
  else if (form < 4.5) { vec2 u = q; u.y /= .42+.35*fract(sd*7.3); u /= 1.75; float R = length(u), th = atan(u.y,u.x), arm = pow(.5+.5*cos(2.*(th-2.5*log(R+.08)+t*.35)),1.8); C += c*exp(-R*2.1)*(.22+1.9*arm)*smoothstep(1.35,.5,R)+HOT*exp(-R*R*22.)*2.8+h*exp(-R*R*5.)*.7; A = .75*exp(-R*R*2.6); }
  else { float f = 0.; for (int i = 0; i < 5; i++){ vec4 g = h41(float(i)*5.+sd*70.); vec2 u = rt2((float(i)+.6*g.x)/5.*TAU)*q; f += ln(u.y-.14*sin(u.x*2.5+g.y*9.),max(px*.8,.085))*step(0.,u.x)*exp(-u.x*1.0)*smoothstep(3.,1.5,u.x); } C += h*exp(-r*r*3.)*2.8+c*exp(-r*r)*.6+mix(c,vec3(.8,.6,1.2),.35)*f*1.1; A = .75*exp(-r*r*1.2); }
  C += (c*vC.y*exp(-r*.6)*1.5+HOT*vC.y*exp(-r*r*.8)*2.)*win; o = vec4(C*vB.a,A*min(vB.a,1.));
}`), order);
  }
}

/** You, as large as you are now. Light in every case, and the brightest thing there is. */
export class Self {
  readonly mesh: THREE.Mesh;
  readonly u = { uAt: { value: new THREE.Vector4() }, /** form now, how much of the next, how far it has unfolded, turn */ uF: { value: new THREE.Vector4(0, 0, 1, 0) }, /** way, speed, blinking */ uW: { value: new THREE.Vector4(1, 0, 0, 0) }, uGrew: { value: 0 } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*1.5; gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, TOOLS + /* glsl */ `
in vec2 p; uniform vec4 uAt, uF, uW; uniform float uGrew; const vec3 HOT = vec3(1.,.96,.89);
vec4 form(float n, vec2 p0, float px){
  vec2 p = p0; float r = length(p), a = atan(p.y,p.x), A = 0., t = uTime; vec3 C = vec3(0.); vec2 v = uW.xy;
  if (n < .5) {                                         // a mote in the sun: a grain and its fibres, streaming behind it
    vec3 w = vec3(1.,.80,.52); C = HOT*6.*exp(-r*r/.0052)+w*1.5*exp(-r*r/.020)+w*.24*exp(-r*7.);
    for (int i = 0; i < 9; i++){ vec4 h = h41(float(i)*4.7+3.); float b = (float(i)+.5*h.x)/9.*TAU+.10*sin(t*.7+h.y*9.); vec2 d = normalize(vec2(cos(b),sin(b))-v*uW.z*.9+1e-3), u = vec2(dot(p,d),dot(p,vec2(-d.y,d.x))); float L = .24+.24*h.z, y = u.y-(h.w-.5)*2.6*u.x*u.x-.018*sin(u.x*17.-t*2.2+h.y*20.)*smoothstep(0.,.3,u.x); C += mix(HOT,w,.5)*ln(y,max(px*.75,.0065))*smoothstep(L,L*.35,u.x)*smoothstep(.02,.07,u.x)*1.45; vec2 k = u-vec2(L*.86,(h.w-.5)*2.6*sq(L*.86)); C += HOT*exp(-dot(k,k)/.00016)*step(.4,h.x)*2.; }
    C += w*(ln(r-.36,.012)*.10+smoothstep(.36,.30,r)*.035); A = .6*exp(-r*r/.02);
  } else if (n < 1.5) {                                 // a stone, tumbling, with fire in its cracks
    float tu = uF.w; vec2 q = rt2(tu)*p/.285; vec3 s = stone(q,.37,8); float in_ = smoothstep(px,-px,s.x*.285), an = (s.y+.62*(h41(.37*61.+s.y*7.3).x-.5))/8.*TAU; vec2 nn = vec2(cos(an),sin(an))*rt2(tu); float f = .5+.5*dot(nn,normalize(vec2(-.55,.83))), top = smoothstep(-.34,-.40,s.x+.08*(h11(s.y*3.)-.5)), g = .72+.56*fbm(q*3.2+4.,4); vec3 w = vec3(1.,.60,.30);
    C = (mix(w,HOT,.30)*mix(.16+1.15*f*f,.62,top)*g + HOT*(ln(s.x+.03,.05)*1.9*f*f+ln(s.z,max(px*4.,.045))*(1.-top)*.7) + vec3(1.,.42,.12)*pow(1.-abs(2.*vnoise(q*2.6+9.)-1.),12.)*2.4 + HOT*exp(-dot(q,q)*9.)*3.4)*in_ + w*(exp(-max(s.x,0.)*3.4)*.30+exp(-max(s.x,0.)*12.)*.35)*(1.-in_); A = in_; 
    for (int i = 0; i < 6; i++){ vec4 h = h41(float(i)*9.1+1.); float b = h.x*TAU+t*(.35+.5*h.y)*(h.z > .5 ? 1. : .7), R = .36+.10*h.w; vec2 u = rt2(t*2.*(h.y-.5)+h.x*9.)*(p-R*vec2(cos(b),sin(b)))/(.013+.016*h.z); float z = max(abs(u.x)*.9+abs(u.y)*.6,abs(u.y)); C += mix(w,HOT,.3)*smoothstep(1.1,.9,z)*1.1; }
  } else if (n < 2.5) {                                 // a moon: its phases go by; the dark half still carries earthshine
    float ph = uF.w*.55, z, q_ = r/.285, in_ = smoothstep(px,-px,r-.285), dp; vec2 q = p/.285; z = sqrt(max(1.-q_*q_,0.)); vec2 u = rt2(.4)*q/(.66+.5*z)+7.3+vec2(uF.w*.05,0.), t2 = craters(u,2.1,3.3,dp)*rt2(.4); float d2; vec2 t3 = craters(u*2.3,2.1,8.1,d2)*rt2(.4); vec3 nn = normalize(vec3(q+(t2*.34+t3*.16)*z,z+.02)); float c = .50+.56*cos(ph); vec3 L = normalize(vec3(sin(ph)*.9+.25,.38,c)); float l = smoothstep(-.03,.55,dot(nn,L)), sea = smoothstep(.42,.62,fbm(u*1.1+20.,3)); vec3 w = vec3(.92,.95,1.02);
    C = (mix(w,HOT,.45)*l*(2.3-.95*sea-.75*dp-.35*d2) + vec3(.46,.58,.86)*(.42-.12*dp-.10*sea) + mix(w,HOT,.4)*ln(q_-.985,max(px*4.,.045))*1.6)*in_ + w*(exp(-max(r-.285,0.)*12.)*.42+exp(-max(r-.285,0.)*4.)*.10)*(1.-in_); A = in_;
  } else if (n < 3.5) {                                 // a star: it boils, it throws out loops of fire
    float q_ = r/.255, in_ = smoothstep(px*1.4,-px*1.4,r-.255), z = sqrt(max(1.-q_*q_,0.)); vec2 u = p/.255/(.55+.6*z); float g1 = fbm(u*3.4+vec2(t*.10,-t*.06),4), g2 = 1.-abs(2.*fbm(u*5.+g1*2.+t*.12,3)-1.); vec3 fire = mix(vec3(1.,.34,.05),vec3(1.,.80,.42),smoothstep(.25,.80,g1*.75+z*.45)), wh = HOT; float o_ = max(r-.255,0.), n1 = wn((a+PI)/TAU*11.,t*.45,11.), n2 = wn((a+PI)/TAU*29.,-t*.9,29.);
    C = (fire*(.95+.75*z)*(.55+.9*g1)+vec3(1.,.72,.34)*pow(g2,6.)*1.1+wh*exp(-q_*q_*7.)*3.2)*in_ + vec3(1.,.58,.18)*(exp(-o_*(17.-9.*n1))*(.55+1.5*n1*n1)+exp(-o_*30.)*.9+exp(-o_*3.6)*(.10+.16*n2*n1))*(1.-in_); A = in_*.9;
    for (int i = 0; i < 3; i++){ float b = float(i)*2.2+.5+t*.09, s = .5+.5*sin(t*.55+float(i)*2.1); vec2 c = vec2(cos(b),sin(b)), y = p-c*.25; vec2 w = vec2(dot(y,vec2(-c.y,c.x)),dot(y,c)); float R = .075+.030*float(i%2), H = 1./(.5+.9*s), l = length(vec2(w.x,w.y*H)); C += vec3(1.,.36,.09)*(ln(l-R,max(px,.0085+.004*n2))*2.4+ln(l-R,.030)*.35)*(1.-in_)*s; }
  } else if (n < 4.5) {                                 // a galaxy: a wheel of a hundred thousand million
    vec2 q = rt2(-.42)*p; q.y /= .66; float R = length(q)/.56, th = atan(q.y,q.x), lr = log(R+.09), ar = th-2.9*lr+t*.42, arm = pow(.5+.5*cos(2.*ar),2.6), lane = pow(.5+.5*cos(2.*ar+1.0),7.), nz = fbm(rt2(-t*.21)*q*13.+3.,4), win = smoothstep(1.32,.62,R); vec3 blue = vec3(.42,.58,1.3), rose = vec3(1.,.36,.62), gold = vec3(1.,.76,.42);
    C = mix(gold,blue,smoothstep(.12,.55,R))*exp(-R*2.0)*(.35+3.2*arm*(.35+1.2*nz))*(1.-.55*lane*smoothstep(.1,.3,R))*win*1.25; vec2 g = rt2(-t*.21-1.2*lr)*q*34., c = floor(g); vec4 h = h41(dot(c,vec2(1.,71.))+5.); vec2 f = fract(g)-.2-.6*h.xy; C += mix(vec3(.75,.85,1.2),rose,step(.86,h.w))*exp(-dot(f,f)*22.)*step(.45,h.z)*(.25+2.2*arm)*win*(.5+.5*h.z)*smoothstep(.10,.3,R);
    C += HOT*6.5*exp(-r*r/.0050)+gold*2.0*exp(-dot(q,q)/.020)+blue*.10*exp(-r*2.6); A = clamp(exp(-R*R*1.7)*.80,0.,1.);
  } else {                                              // everything: the web, with all its lights, and you are the knot in it
    vec3 vi = vec3(.72,.52,1.25), ro = vec3(1.,.66,.70); float br = .5+.5*sin(t*.8); C = HOT*6.5*exp(-r*r/.0060)+mix(ro,HOT,.4)*1.9*exp(-r*r/.026)+vi*(.30*exp(-r*5.)+.10*exp(-r*1.9));
    for (int i = 0; i < 9; i++){ vec4 h = h41(float(i)*6.3+11.); float b = (float(i)+.55*h.x)/9.*TAU+.045*t+.06*sin(t*.5+h.y*9.); vec2 d = vec2(cos(b),sin(b)), u = vec2(dot(p,d),dot(p,vec2(-d.y,d.x))); float L = .55+.55*h.z, bend = .055*sin(u.x*7.+h.w*20.+t*.3)*smoothstep(.05,.4,u.x), k = max(1.-u.x/L,0.), run = .55+.9*pow(.5+.5*sin(u.x*15.-t*2.6+h.y*20.),4.); if (u.x > 0.) C += (mix(vi,HOT,.45*k)*ln(u.y-bend,max(px*.8,.0060+.009*k*k))*2.0*run+vi*exp(-abs(u.y-bend)*30.)*.32)*k; vec2 y = u-vec2(L*.62,.055*sin(L*.62*7.+h.w*20.+t*.3)*1.); vec3 ir = .55+.45*cos(TAU*(h.x+vec3(0.,.33,.67))); C += (HOT*exp(-dot(y,y)/.00022)*2.2+ir*exp(-dot(y,y)/.0014)*.9)*(.7+.3*sin(t*2.+h.y*30.));  }
    C += vi*ln(r-.30-.012*br,.020)*.16; A = .7*exp(-r*r/.030);
  }
  return vec4(C,A);
}
void main(){
  float r = length(p); if (r > 1.49) discard; float px = uUnit/uPx, un = max(uF.z,.02), n = uF.x, k = uF.y, S = 1.+.16*uGrew; vec2 q = p/(un*S); float edge = smoothstep(1.48,.95,r); vec4 c = vec4(0.); if (k < .999) c += form(n,q,px/(un*S))*(1.-k); if (k > .001) c += form(min(n+1.,5.),q,px/(un*S))*k;
  float blink = mix(1.,.42+.58*(.5+.5*sin(uTime*13.)),uW.w); o = vec4(c.rgb*edge*blink*uAt.w,c.a*uAt.w);
}`), order);
  }
}

/** What your line is made of at this size, laid round the hair of light. */
export class Cord {
  readonly mesh: THREE.Mesh; private g = quadGeo(1); readonly u; readonly uForm = { value: new THREE.Vector4(0, 0, 1, 0) };
  constructor(frame: Frame, private strand: Strand, line: Uniforms, order: number) {
    this.u = { uLine: line.uLine!, uLen: line.uLen!, uGain: line.uGain!, uTo: line.uTo!, uFull: line.uFull!, uForm: this.uForm, uLast: { value: 1 } };
    const m = sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; uniform sampler2D uLine; uniform float uLast; out vec3 vQ; out vec3 vC;                       // Q: along, across, heat. Neighbours share their edge, so nothing is drawn twice
vec4 at(int i){ return texelFetch(uLine,ivec2(i,0),0); }
void main(){ int last = int(uLast), i = min(gl_InstanceID*2,last), j = min(i+2,last), k = aV.x < 0. ? i : j; vec4 c = at(k); vec2 d = at(min(k+2,last)).xy-at(max(k-2,0)).xy; float l = length(d); vec2 t = l > 1e-5 ? d/l : vec2(1.,0.); const float e = .27;
  vQ = vec3(c.z,aV.y*e,c.w); vC = texelFetch(uLine,ivec2(k,1),0).rgb; if (i >= j) { gl_Position = vec4(2.,2.,2.,1.); return; } gl_Position = uVP*vec4(c.xy+vec2(-t.y,t.x)*aV.y*e,0.,1.); gl_Position.z = 0.; }`, TOOLS + /* glsl */ `
in vec3 vQ, vC; uniform float uLen, uGain, uTo, uFull; uniform vec4 uForm; const vec3 HOT = vec3(1.,.95,.88);
vec3 cord(float n, float s, float y, float u, float px, vec3 tint){
  float x = abs(y), sg = y > 0. ? 1. : 0., t = uTime, k = 1.-.45*u; vec3 C = vec3(0.);
  if (n < .5) {                                         // a thread of lint: fine hairs, and motes which cling to it
    for (int j = -1; j < 2; j++){ float id = floor(s/.13)+float(j); vec4 h = h41(id*2.3+sg*57.); float L = .05+.17*h.y*h.y, lean = (h.z-.5)*1.5, w = max(px*.7,.0045); float c = (id+h.x)*.13+lean*x+(h.w-.5)*6.*x*x+.008*sin(t*1.3+id); C += mix(tint,HOT,.35)*ln((s-c)/sqrt(1.+lean*lean),w)*smoothstep(L,L*.3,x)*.62; vec2 m = vec2(s-(id+h.w)*.13,x-.05-.15*h.x-.012*sin(t+id*3.)); C += HOT*exp(-dot(m,m)/.00009)*step(.62,h.z)*1.2; }
  } else if (n < 1.5) {                                 // a trail of rubble
    for (int j = -1; j < 2; j++){ float id = floor(s/.115)+float(j); vec4 h = h41(id*3.1+sg*91.), g = h41(id*5.7+sg*13.+4.); float z = .011+.026*h.y*h.y, Y = .035+.13*h.x*h.x+z; vec2 m = rt2(t*(g.x-.5)*1.6+g.y*9.)*vec2(s-(id+h.z)*.115,x-Y)/z; float d = max(max(abs(m.x)*.92,abs(m.y)*1.05),abs(m.x+m.y)*.74)-1.; float in_ = smoothstep(px/z,-px/z,d); C = max(C,mix(tint,vec3(1.,.70,.42),.55)*in_*(.40+1.15*smoothstep(.7,-.9,m.x+m.y*.6))*step(.28,h.w)); }
  } else if (n < 2.5) {                                 // rings, as a planet has them
    float w = max(px*.7,.0055), f = .72+.4*wn(s*1.7+t*.5,5.,4096.); C = vec3(.80,.90,1.08)*(ln(x-.052,w)*.75+ln(x-.076,w*1.6)*.42+ln(x-.118,w*1.2)*.52+ln(x-.142,w)*.26+ln(x-.180,w)*.13)*f + mix(tint,vec3(.7,.82,1.),.6)*smoothstep(.040,.055,x)*smoothstep(.160,.140,x)*.085*(1.-.8*ln(x-.098,.010)); C *= smoothstep(0.,.6,s)*smoothstep(0.,.6,uLen-s);
  } else if (n < 3.5) {                                 // fire, and loops of it which rise and fall back
    float a = wn(s*2.6+t*1.6,3.+sg*20.,4096.), b = wn(s*7.+t*3.4,9.+sg*20.,4096.), w = .030+.10*a*a, f = clamp(1.-x/w-(1.-b)*.32,0.,1.); C = mix(vec3(1.,.20,.03),vec3(1.,.66,.24),f)*f*1.9;
    for (int j = 0; j < 2; j++){ float id = floor(s/.62+.5*float(j)), c = (id+.5-.5*float(j))*.62; vec4 h = h41(id*7.7+sg*31.+float(j)*3.); float up = .5+.5*sin(t*(.6+.5*h.x)+h.y*TAU), l = length(vec2((s-c-(h.z-.5)*.1)*1.25,x/(.65+.9*up))); float R = .075+.05*h.w; C += vec3(1.,.38,.09)*(ln(l-R,max(px*.8,.0075))*1.35+ln(l-R,.024)*.20)*up*step(.42,h.z); }
  } else if (n < 4.5) {                                 // a stream of stars
    float dust = wn(s*1.9+t*.25,7.+y*11.,4096.); C = mix(tint,vec3(.42,.50,1.25),.65)*exp(-x*x/.0075)*(.10+.42*dust*dust); for (int j = 0; j < 3; j++){ float K = j == 0 ? .052 : j == 1 ? .085 : .14; vec2 g = vec2(s+t*.03*float(j+1),y)/K, c = floor(g); vec4 h = h41(dot(c,vec2(1.,113.))+float(j)*41.); vec2 m = (g-c-.18-.64*h.xy)*K; float z = max(px*.75,.0042+.0055*float(j)*h.w); C += mix(vec3(.62,.75,1.25),vec3(1.,.78,.55),step(.62,h.w))*exp(-dot(m,m)/(z*z))*step(.35,h.z)*exp(-x*x/.022)*(.8+.7*float(j))*(.8+.2*sin(t*3.*h.x+h.y*40.)); }
  } else {                                              // threads of the web: they part, and meet again in knots
    float w = max(px*.7,.0058), kn = 0.; for (int j = 0; j < 4; j++){ float fj = float(j), env = abs(sin(s*PI/1.25))*(.75+.5*wn(s*.6,fj*5.,4096.)), c = env*(.040+.036*fj)*(j%2 == 0 ? 1. : -1.)+.010*sin(s*9.+fj*2.+t*.6); C += mix(vec3(.70,.48,1.25),vec3(1.,.66,.80),fj*.22)*(ln(y-c,w)*(.95-.15*fj)+exp(-abs(y-c)*55.)*.13)*(.65+.6*wn(s*2.2+t*1.4,fj*9.,4096.)); } vec2 m = vec2((fract(s/1.25+.5)-.5)*1.25,y); C += mix(vec3(1.,.72,.85),HOT,.4)*(exp(-dot(m,m)/.0011)*2.+exp(-length(m)*22.)*.55);
  } return C*k; }
void main(){
  float s = vQ.x, y = vQ.y, x = abs(y), px = uUnit/uPx, u = clamp(s/uLen,0.,1.), heat = vQ.z; vec3 tint = vC, C = vec3(0.);
  if (uForm.y < .999) C += cord(uForm.x,s,y,u,px,tint)*(1.-uForm.y); if (uForm.y > .001) C += cord(min(uForm.x+1.,5.),s,y,u,px,tint)*uForm.y;
  C *= smoothstep(.265,.20,x)*smoothstep(.12,.45,s)*smoothstep(0.,.25,uLen-s)*(1.-smoothstep(uTo-.25,uTo,s))*(1.+.5*uFull)*(1.-.6*min(heat,1.)); o = vec4(C*uGain*uForm.z,0.);
}`);
    m.blendEquation = THREE.MaxEquation; this.mesh = mesh(this.g, m, order); this.mesh.visible = false;
  }
  show(k: number): void { const n = this.strand.n; this.uForm.value.z = k; this.u.uLast.value = Math.max(n - 1, 1); this.mesh.visible = k > 0.01 && n > 2; this.g.instanceCount = Math.max(1, Math.ceil((n - 1) / 2)); }
}

/** From one size to the next: the whole world you knew is inside a ring, the ring closes round you, and you are the next thing. */
export class Leap {
  readonly mesh: THREE.Mesh; readonly u = { /** where, how far the ring is, strength */ uAt: { value: new THREE.Vector4(0, 0, 9, 0) }, /** how often the world has been halved, how fast, seconds since you arrived */ uG: { value: new THREE.Vector4(0, 0, 9, 0) }, uFrom: { value: new THREE.Vector3() }, uNext: { value: new THREE.Vector3() } };
  constructor(frame: Frame, order: number) {
    this.mesh = mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; uniform vec4 uAt; void main(){ p = aV*23.; gl_Position = uVP*vec4(uAt.xy+p,0.,1.); gl_Position.z = 0.; }`, TOOLS + /* glsl */ `
in vec2 p; uniform vec4 uAt, uG; uniform vec3 uFrom, uNext; const vec3 HOT = vec3(1.,.96,.90);
void main(){
  float r = length(p), px = uUnit/uPx, a = atan(p.y,p.x), A = 0.; vec3 C = vec3(0.);
  if (uAt.w > .001) { float R = uAt.z, x = r-R, k = uAt.w, w = max(px,.010+.012*min(R,6.)), out_ = smoothstep(-w,w,x); 
    C += mix(uFrom,HOT,.45)*ln(x,w)*2.3 + uFrom*exp(-max(-x,0.)*(1.1+3./max(R,.3)))*(1.-out_)*.34 + uNext*exp(-max(x,0.)*2.4)*out_*.20; A = out_*.62*smoothstep(0.,1.2,x);
    // whatever lies there is drawn out towards you
    for (int j = 0; j < 2; j++){ float N = j == 0 ? 120. : 47., ar = (a/TAU+.5)*N, id = mod(floor(ar),N); vec4 h = h41(id*3.3+float(j)*71.); float L = (log2(max(r,.02))+uG.x+h.x*3.)/3., c = floor(L), f = fract(L); vec4 g = h41(id*1.9+c*17.+float(j)*9.); float len = .10+.32*uG.y, st = smoothstep(0.,.04,f-.1)*smoothstep(.1+len,.1,f), da = (fract(ar)-.25-.5*h.y)/N*TAU*r; C += mix(mix(uFrom,uNext,out_),HOT,.35)*ln(da,max(px*.8,.004+.0022*r))*st*step(.45,g.x)*uG.y*(j == 0 ? .45 : .70)*smoothstep(.35,1.4,r); }
    C *= k; A *= k; }
  float t = uG.z; if (t < 1.5) {                        // and there you are
    float R = 13.*(1.-exp(-t*2.1)), x = r-R, win = exp(-t*2.6); C += mix(uNext,HOT,.4)*(ln(x,.03+.05*t)*2.2+ln(x+.35+.5*t,.02+.03*t)*.8)*win + uNext*exp(-max(-x,0.)*1.3)*step(x,0.)*.16*win + HOT*5.*exp(-t*9.)*exp(-r*2.6); float N = 60., ar = (a/TAU+.5)*N, id = mod(floor(ar),N); vec4 h = h41(id*5.1+3.); float L = (1.2+4.6*h.y*h.y)*(1.-exp(-t*7.)); C += mix(HOT,uNext,.5)*ln((fract(ar)-.3-.4*h.x)/N*TAU*r,max(px*.8,.010)*(1.1-min(r/L,1.)))*smoothstep(L,L*.2,r)*smoothstep(.3,.6,r)*step(.35,h.z)*2.2*exp(-t*4.); }
  o = vec4(C,A);
}`), order); this.mesh.visible = false;
  }
}
