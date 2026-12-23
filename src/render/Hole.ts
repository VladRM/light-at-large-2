import * as THREE from 'three';
import { NOISE } from './glsl';
import { mesh, quadGeo, sceneMat, type Frame } from './util';

/**
 * A black hole. Every pixel near it is a ray of light bent by the mass (Schwarzschild, units of its radius), which may
 * cross the thin tilted disc of gas once in front and once behind: hence the arch over the top and the smile below.
 * The gas is what the chamber has gathered so far. Round it stands the clock of the round.
 */
export class Hole {
  readonly group = new THREE.Group();
  readonly u = {
    uTintL: { value: new THREE.Vector3() }, uTintR: { value: new THREE.Vector3() },
    uGrow: { value: 0 }, uClock: { value: 1 }, uGlow: { value: 1 }, uTurn: { value: 1 }, uBack: { value: 0 }, uRoll: { value: -0.27 }, uWarm: { value: 0 },
  };
  constructor(frame: Frame) {
    this.group.add(mesh(quadGeo(1), sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; out vec2 p; void main(){ p = aV*4.4; vec3 P = uPupil.xyz + (uCamRight*p.x + uCamUp*p.y)*uPupil.w; vec4 C = uVP*vec4(P,1.); if (uPupil.w < .004 || C.w < .5) C = vec4(2.,2.,2.,1.); C.z = 0.; gl_Position = C; }`, NOISE + /* glsl */ `
in vec2 p; uniform vec3 uTintL, uTintR; uniform float uGrow, uClock, uGlow, uTurn, uBack, uRoll, uWarm;
const float R = .85, K = 2.598/.85, RIN = 2.75;
float ln(float d, float w){ float x = d/w; return exp(-x*x); }
vec3 N, E1, E2; float ROUT;
/** threads of gas; the inner ones run faster, and two phases hide the winding up */
float gas(float q, float a){
  float w = 2.1*pow(q/3., -1.5); float T = uFlow*.16; float s = 0.;
  for (int i = 0; i < 2; i++){
    float ph = fract(T + float(i)*.5), g = 1.-abs(2.*ph-1.); float b = a - (ph-.5)*6.*w; vec2 c = vec2(cos(b), sin(b));
    float n = vnoise(vec2(q*3.4, 3.) + c*1.3)*.55 + vnoise(vec2(q*9.5, 9.) + c*2.1)*.45; float f = vnoise(vec2(q*23., 5.) + c*3.);
    s += g*(pow(n, 2.2)*2.1 + pow(f, 3.)*.55);
  }
  return s;
}
void disc(vec3 X, vec3 V, float k, inout vec3 C, inout float tr){
  float q = length(X); if (q < RIN || q > ROUT) return;
  float a = atan(dot(X,E2), dot(X,E1)); float x = (q-RIN)/(ROUT-RIN);
  float body = smoothstep(0.,.10,x)*pow(1.-x, 1.6)*mix(1., .55, smoothstep(0.,.3,x)); float g = gas(q, a);
  vec3 T = cross(N, X)/q*uTurn; float beta = .72*inversesqrt(q*1.4); float D = 1./(1. + beta*dot(T, normalize(V)));   // towards us: brighter
  float I = k*body*(.16+g)*pow(D, 3.4)*sqrt(1.-1./q);
  vec3 tint = mix(uTintL, uTintR, smoothstep(-5., 5., X.x)); tint = mix(tint, vec3(1.,.86,.70), .30);
  vec3 c = mix(vec3(1.,.90,.78), tint, smoothstep(0., .42, x + (1.-D)*.35));
  C += tr*c*I*1.25; tr *= 1. - clamp(k*body*(.25+g)*.85, 0., .9);
}
void main(){
  float r = length(p); if (r > 4.3) discard; float px = max(fwidth(p.x), 1e-5);
  float inc = 1.475 + .02*sin(uTime*.11), roll = uRoll + .03*sin(uTime*.07);
  N = vec3(sin(roll)*sin(inc), cos(roll)*sin(inc), cos(inc)); E1 = normalize(cross(vec3(0.,0.,1.), N)); E2 = cross(N, E1);
  ROUT = mix(4.2, 12.4, min(uGrow + .22*uWarm*(1.-uGrow), 1.));
  vec3 C = vec3(0.); float tr = 1.; float b = r*K;
  if (b < ROUT + .7){
    float z0 = ROUT + .6; vec3 X = vec3(p*K, z0), V = vec3(0.,0.,-1.); float h2 = b*b; vec3 A = -X*(1.5*h2/pow(dot(X,X), 2.5)); float s0 = dot(X,N); int hits = 0;
    for (int i = 0; i < 62; i++){
      float q2 = dot(X,X), q = sqrt(q2); if (q < 1.03 || X.z < -z0 || hits > 1) break;
      float dt = .135*q; vec3 Y = X + V*dt + .5*A*dt*dt; float s1 = dot(Y,N);
      if (s0*s1 < 0.) { float f = dt*s0/(s0-s1); for (int j = 0; j < 2; j++) f -= dot(X + V*f + .5*A*f*f, N)/dot(V + A*f, N); disc(X + V*f + .5*A*f*f, V, (hits > 0 ? .5 : 1.)*(mix(X.z,Y.z,.5) < 0. ? .50 : 1.35)*smoothstep(.0,.05,abs(r-R)), C, tr); hits++; }
      float y2 = dot(Y,Y); vec3 B = -Y*(1.5*h2/(y2*y2*sqrt(y2))); V += .5*(A+B)*dt; A = B; X = Y; s0 = s1;
    }
  }
  C *= mix(vec3(1.), vec3(1.55,1.32,1.05), uWarm)*(.26 + .85*uGrow)*(1. + .22*uPulse + .5*uSwell);
  // the photon ring, one hair of light
  vec2 e = p/max(r,1e-4); float dop = .5 - .5*dot(e, E1.xy)*uTurn; float cover = 1.-smoothstep(R-px, R+px*.5, r);
  vec3 tint = mix(uTintL, uTintR, smoothstep(-1.,1.,p.x)); vec3 warm = mix(tint, vec3(1.,.94,.86), .72);
  float x = max(r-R, 0.);
  vec3 ring = warm*(ln(r-R*1.015, max(1.15*px,.0075))*(.55 + 1.7*dop*dop + .3*uPulse + .8*uSwell) + ln(r-R*1.075, max(px*.8,.004))*.16);
  ring += tint*exp(-x*4.2)*(.030+.07*dop)*(1.+uSwell);
  C += ring*tr*(1.-cover);
  float a = 1.-tr*(1.-cover); C *= uGlow;
  // the clock: sixteen fine marks and one bright hand
  if (uClock > .002){
    const float RC = 1.62; float an = atan(p.y,p.x); vec3 ink = mix(tint, vec3(.80,.90,1.), .6);
    float sa = uDir < 0. ? mod(an/TAU - .25 + 2., 1.) : mod(.25 - an/TAU + 2., 1.);
    float k = fract(sa*16.+.5)-.5, id = mod(floor(sa*16.+.5), 16.); float four = step(mod(id+.01, 4.), .1);
    float w = max(px*.85, .0045);
    float c = ln(k/16.*TAU*r, w)*smoothstep(px, -px, abs(r-RC) - .028 - .034*four)*(.20 + .30*four);
    float back = mod(uBeat/16. - sa + 1., 1.);
    c += ln(r-RC, w)*(.075 + (sa < uBeat/16. ? .13 : 0.) + .55*exp(-back*22.));
    float ha = uBeat/16.*TAU; vec2 hd = uDir < 0. ? vec2(-sin(ha), cos(ha)) : vec2(sin(ha), cos(ha)); vec2 hp = vec2(dot(p,hd), dot(p,vec2(-hd.y,hd.x)));
    float hand = ln(hp.y, w*1.15)*smoothstep(RC-.30, RC-.02, hp.x)*smoothstep(RC+.015, RC, hp.x); vec2 q = hp - vec2(RC,0.);
    vec3 hc = vec3(1.,.97,.92)*(hand*.95 + exp(-dot(q,q)/.0011)*2.1 + exp(-dot(q,q)/.012)*.16)*(1.+1.4*uBack);
    C += (ink*c*(1.+1.6*uBack) + hc)*uClock;
  }
  o = vec4(C*smoothstep(4.3, 3.6, r), a);
}`), 6));
  }
}
