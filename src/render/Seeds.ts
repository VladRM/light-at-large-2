import * as THREE from 'three';
import type { Seed, SeedView, Vec, View } from '../core/types';
import { COLORS, LINE_FS, LINE_VS, NOISE } from './glsl';
import { mesh, quadGeo, sceneMat, stripGeo, type Frame } from './util';

const MAX = 48, PTS = 96;

const cr = (a: number, b: number, c: number, d: number, f: number) =>
  0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
/** Uniform Catmull–Rom through the control points of an arc, u 0..1. */
export function arcPoint(p: Vec[], u: number, out: Vec): Vec {
  const n = p.length - 1; if (n <= 0) { out.x = p[0]?.x ?? 0; out.y = p[0]?.y ?? 0; return out; }
  const x = Math.min(Math.max(u, 0), 1) * n, i = Math.min(Math.floor(x), n - 1), f = x - i;
  const a = p[Math.max(i - 1, 0)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(i + 2, n)]!;
  out.x = cr(a.x, b.x, c.x, d.x, f); out.y = cr(a.y, b.y, c.y, d.y, f); return out;
}

export class Seeds {
  readonly group = new THREE.Group();
  private geo = quadGeo(0); private arcGeo = stripGeo(PTS, 0);
  private a = new Float32Array(MAX * 4); private b = new Float32Array(MAX * 4); private c = new Float32Array(MAX * 4); private d = new Float32Array(MAX * 4);
  private at: THREE.InstancedBufferAttribute[] = [];
  private path = new Float32Array(MAX * PTS * 4); private pathTex: THREE.DataTexture; private cached: (Seed | null)[] = new Array(MAX).fill(null);
  private fade = new Float32Array(MAX); private ap = new Float32Array(MAX); private calm = new Float32Array(MAX);
  readonly u = { uPath: { value: null as THREE.Texture | null }, uArc: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uArc2: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uShow: { value: 1 } };

  constructor(frame: Frame) {
    this.pathTex = new THREE.DataTexture(this.path, PTS, MAX, THREE.RGBAFormat, THREE.FloatType); this.u.uPath.value = this.pathTex;
    const names = ['iA', 'iB', 'iC', 'iD'];
    [this.a, this.b, this.c, this.d].forEach((arr, i) => { const at = new THREE.InstancedBufferAttribute(arr, 4); at.setUsage(THREE.DynamicDrawUsage); this.at.push(at); this.geo.setAttribute(names[i]!, at); });

    // iA x,y,kind,approach  iB open,rungAge,rungBy,owner(-9 none)  iC missedAge,rose,ride,near  iD progress,fade,phase,reversed
    const mat = sceneMat(frame, this.u, /* glsl */ `
in vec2 aV; in vec4 iA, iB, iC, iD; out vec2 p; flat out vec4 A, B, C, D;
void main(){ p = aV*2.35; A=iA; B=iB; C=iC; D=iD; gl_Position = uVP*vec4(vec3(iA.xy,0.)+vec3(p,0.),1.); }`, COLORS + NOISE + /* glsl */ `
in vec2 p; flat in vec4 A, B, C, D; uniform float uShow; float PX;
float ln(float d, float w){ float x = d/(w*PX); return exp(-x*x); }
float arcs(float a, float n, float gap){ float k = abs(fract(a/TAU*n)-.5)*2.; return smoothstep(gap-.03, gap+.03, 1.-k+1e-4 + (gap<=.001?1.:0.)); }
void main(){
  float fw = fwidth(p.x); PX = max(uUnit*1., fw*.72);
  float r = length(p), an = atan(p.y,p.x);
  float ap = A.w, open = B.x, rung = B.y, miss = C.x; bool rose = C.y > .5; bool owned = B.w > -8.; bool arc = A.z > .5 && A.z < 1.5; bool knot = A.z > 1.5;
  vec3 gold = rose ? ROSE : GOLD; vec3 hot = rose ? vec3(1.,.55,.66) : vec3(1.,.80,.42);
  float app = smoothstep(0., .16, ap); float t = uFlow + D.z*9.;
  float R = .62; vec3 c = vec3(0.); float cover = 0.;
  float late = smoothstep(.72, 1., ap); float ease = 1.-ap; 
  float isRung = step(0., rung);
  if (!knot){
    if (rung < 0. && miss < 0.){
      float ra = R*(1. + 2.35*pow(max(ease,0.),1.15));
      if (!owned){
        float beatIn = .5+.5*cos(t*2.);
        // the hole to be filled: a fine double ring
        float ringB = ln(r-R, 1.15 + .9*open)*(.34 + .28*smoothstep(.25,.7,ap) + .6*late + 2.4*open);
        ringB += ln(r-R*.90, .62)*.20;
        // marks round the ring
        float k = fract(an/TAU*24.+.5)-.5; ringB += ln(k/24.*TAU*r, .7)*smoothstep(.055,.045,abs(r-R*.95))*.0;
        c += mix(gold,hot,.25+.5*open)*ringB*app;
        // the closing iris: six blades of light which join exactly on the beat
        float gap = .46*pow(max(ease,0.),.8);
        float b = arcs(an + ease*2.1*(rose?-1.:1.) + .4, rose ? 5. : 6., gap);
        float bl = ln(r-ra, 1.05 + .75*late)*b*(.16 + 1.7*late*late + .45*ap);
        c += mix(gold,hot,.35+late*.4)*bl*app;
        // light gathers between the two rings
        float between = smoothstep(ra+.02, ra-.10, r)*smoothstep(R-.02,R+.03,r); float rim_ = clamp((r-R)/max(ra-R,.02),0.,1.); c += gold*between*.030*rim_*rim_*late*late*late*app;   // a whisper, only just before it closes
        float inner = smoothstep(R, R-.03, r); c += gold*inner*(.018*late*late + .14*open)*pow(r/R, 5.)*app;
        // heart
        float m = exp(-r*r/.0016); c += hot*m*(.9+1.5*late+1.5*open)*app;
        if (rose){ float pt = R*.46*(.62+.38*abs(cos(an*2.5+t*.12))); c += gold*ln((r-pt)*.8,.75)*.55*app; }
        else { float pt = R*(.20+.035*cos(an*6.+t*.3)); c += gold*ln(r-pt,.65)*.32*app; }
      } else {
        vec3 h = mix(hueCol(B.w), vec3(.35,.45,.55), .25);
        float soon = smoothstep(.90, 1., ap), calm = D.w; vec3 pure = hueCol(B.w); c += h*ln(r-R, .72)*(.016+.26*soon)*app;
        // in a lesson the ring somebody has taken stays in sight, in the colour of its light, and closes like any other
        c += pure*(ln(r-R, 1.05)*(.42+.55*late) + ln(r-R*.90,.62)*.12 + ln(r-ra, .95+.4*late)*(.20+.75*late)*step(R,ra) + exp(-r*r/.0014)*.6)*app*calm;
        c += h*ln(r-ra, .66)*.16*soon*app*step(R,ra);
        c += h*exp(-r*r/.0010)*(.05+.2*soon)*app;
      }
      if (arc){ // a rider's mark inside travelling rings
        vec3 h = owned ? hueCol(B.w)*.3 : gold; float q = D.x > 0. ? 1. : .55;
        c += h*ln(r-R*1.14,.62)*arcs(an - t*1.2, 3., .62)*q*app;
        c += h*ln(r-R*.62,.62)*arcs(an + t*.9, 3., .55)*q*.6*app;
        // how much of the ride is yours
        float pr = mod(.25 - an/TAU + 1., 1.); c += hot*ln(r-R*1.27,1.2)*step(pr, C.z)*(owned?0.:1.1);
      }
    } else if (isRung > .5){
      vec3 h = hueCol(B.z); h = B.z < -1.5 ? (rose ? vec3(1.,.42,.55) : vec3(1.,.78,.46)) : h;
      if (arc && open > .5){ h = mix(h, hot, .4);
        c += h*ln(r-R, 1.2)*.95 + h*exp(-r*r/.0016);
        c += h*ln(r-R*1.14,.62)*arcs(an - t*1.2, 3., .62);
        c += h*smoothstep(R,R-.03,r)*.10*pow(r/R,3.);
        float pr = mod(.25 - an/TAU + 1., 1.); c += hot*ln(r-R*1.27,1.3)*step(pr, C.z)*1.3;
      } else {
      float mine = B.z < -1.5 ? 1. : .42; float g = exp(-rung*3.6)*mine, st = exp(-rung*1.7)*mine;
      float R2 = R*(1.-.30*(1.-exp(-rung*2.4)));
      c += h*ln(r-R2, .75+1.4*g)*(.012 + .42*st + 2.8*g);
      c += h*smoothstep(R2, R2-.05, r)*(.02*st + .30*g)*(.10+.90*pow(r/R2,4.));
      c += mix(h,vec3(1.),.3)*exp(-r*r/.0018)*(.05+1.9*st);
      float pt = R2*(.42+.16*cos(an*(rose?5.:6.) + rung*.6)*(1.-exp(-rung*3.))); c += h*ln((r-pt)*.8,.62)*(.42*st);
      }
    } else { // a sigh
      float m = max(miss,0.); float s = 1.-exp(-m*1.7); vec3 h = mix(gold, vec3(.22,.30,.42), smoothstep(0.,.7,m)); if (owned) h = hueCol(B.w)*.3;
      float al = exp(-m*1.55);
      c += h*ln(r-R*(1.+.30*s), .9)*arcs(an+s*.5, 6., .02+.75*s)*.55*al;
      c += h*exp(-r*r/.0016)*.5*al;
    }
  } else {
    // eclipse. nothing to touch, only something for the line to cross
    float K = .25; vec3 rim = rose ? vec3(1.,.30,.48) : vec3(.46,.40,.95); float near = C.w;
    float gA = isRung*exp(-max(rung,0.)*2.6);
    vec3 h = owned && isRung < .5 ? hueCol(B.w)*.55 : rim; if (isRung > .5) h = mix(rim, hueCol(B.z), .6);
    float al = app*(miss >= 0. ? exp(-miss*1.5) : 1.)*(.45+.55*smoothstep(.35,.8,ap)); if (isRung > .5) al = smoothstep(.95, .12, rung);     // an answered eclipse is gone within a second
    float dim = owned && isRung < .5 ? .38 : 1.;
    cover = smoothstep(K+fw, K-fw, r)*al*.97;
    float cres = .5+.5*cos(an - 2.2 - .15*sin(t*.3)); cres = pow(cres, 3.);
    float x = max(r-K,0.);
    float hair = vnoise(vec2(cos(an),sin(an))*17. + 3.) ;
    c += mix(h,vec3(.9,.92,1.),.30)*ln(r-K, .95)*(.24 + 1.1*cres + 1.4*near + 5.*gA)*dim;
    c += h*exp(-x*(16.-6.*near))*step(K,r)*(.04 + .22*cres + .4*near + 1.6*gA)*(.4+hair)*dim;
    c += h*exp(-x*4.5)*step(K,r)*.018*dim;
    // two notches: where a line may enter and leave
    float na = an - .7 - t*.08; float nn = abs(sin(na)); c += h*ln(nn*r,.8)*smoothstep(K+.07,K+.09,r)*smoothstep(K+.19,K+.16,r)*(.5+1.2*near)*step(isRung,.5)*dim;
    // closing: a ring of fine dashes
    if (isRung < .5 && miss < 0.){
      float ra = K*1.0 + 1.05*pow(max(ease,0.),1.1);
      float dash = smoothstep(.25,.35,abs(fract(an/TAU*32.)-.5)*2.*.9);
      c += mix(h,vec3(.8,.85,1.),.35)*ln(r-ra,.85+.5*late)*dash*(.16+.75*late*late)*dim;
      c += h*open*ln(r-K*1.12,1.)*1.3*dim;
    }
    c *= (1.-cover*.98);
    c += mix(h,vec3(1.),.5)*gA*exp(-r*r/.012)*1.4;
    c *= al;
  }
  float f = D.y*uShow;
  o = vec4(c*f, cover*f);
}`);
    this.group.add(mesh(this.geo, mat, 8));

    const arcMat = sceneMat(frame, this.u, COLORS + LINE_VS + /* glsl */ `
in vec2 aV; out vec3 vC; out float vS; out float vU; flat out vec4 vA; uniform sampler2D uPath; uniform vec4 uArc[${MAX}], uArc2[${MAX}]; uniform float uShow;
void main(){
  int k = gl_InstanceID; int row = int(uArc2[k].x); int i = int(aV.x); int m = ${PTS - 1};
  vec4 a = texelFetch(uPath,ivec2(max(i-1,0),row),0), b = texelFetch(uPath,ivec2(i,row),0), c = texelFetch(uPath,ivec2(min(i+1,m),row),0);
  gl_Position = lineClip(vec3(a.xy,0.),vec3(b.xy,0.),vec3(c.xy,0.),aV.y,.95);
  vA = uArc[k]; vS = b.z; vU = float(i)/float(m); vC = uArc2[k].y > -8. ? hueCol(uArc2[k].y)*.32 : (uArc2[k].z > .5 ? ROSE : GOLD); vC *= uShow;
}`, LINE_FS + /* glsl */ `
in vec3 vC; in float vS; in float vU; flat in vec4 vA; // approach, progress, alpha, ridden
void main(){
  float ap = vA.x, pr = vA.y; float sp = .17; float d = abs(fract(vS/sp)-.5)*sp; float w = max(fwidth(vS), 1e-4);
  float dotI = exp(-pow(d/max(uUnit*1.35, w*.8),2.))*1.15;
  float draw = smoothstep(vU-.02, vU+.06, ap*1.45);      // the way draws itself ahead of time
  float ahead = smoothstep(pr-.004, pr+.012, vU);
  float run = pow(.5+.5*cos(TAU*(vU*2.2 - uTime*.55)), 6.)*(1.-step(.0001,pr));
  float I = dotI*(.26+.5*run)*draw*ahead + (1.-ahead)*vA.w*(.34 + .9*exp(-(pr-vU)*7.));
  o = vec4(vC*I*lineI()*vA.z, 0.);
}`);
    this.group.add(mesh(this.arcGeo, arcMat, 7));
  }

  private rebuild(i: number, s: Seed): void {
    this.cached[i] = s; if (s.kind !== 'arc') return;
    let len = 0, lx = 0, ly = 0; const v: Vec = { x: 0, y: 0 };
    for (let j = 0; j < PTS; j++) {
      arcPoint(s.path, j / (PTS - 1), v); if (j) len += Math.hypot(v.x - lx, v.y - ly); lx = v.x; ly = v.y;
      const o = (i * PTS + j) * 4; this.path[o] = v.x; this.path[o + 1] = v.y; this.path[o + 2] = len;
    }
    this.pathTex.needsUpdate = true;
  }

  update(view: View, dt: number, near: (s: SeedView) => number, show: number): void {
    let n = 0, na = 0;
    for (let j = 0; j < view.seeds.length && n < MAX; j++) {
      const s = view.seeds[j]!; if (s.seed.kind === 'star' || s.seed.kind === 'shade') continue; const i = n++; if (this.cached[i] !== s.seed) { this.rebuild(i, s.seed); this.fade[i] = 0; this.calm[i] = 0; this.ap[i] = -1; }
      this.fade[i] = Math.min(1, this.fade[i]! + dt * 2.5);
      const kind = s.seed.kind === 'arc' ? 1 : s.seed.kind === 'knot' ? 2 : 0, o = i * 4;
      const span = Math.max(s.seed.span, 1e-3), pr = kind === 1 ? Math.min(Math.max((view.beat - s.seed.beat) / span, 0), 1) : 0;
      this.a[o] = s.pos.x; this.a[o + 1] = s.pos.y; this.a[o + 2] = kind; this.a[o + 3] = Math.min(s.approach, 1);
      this.b[o] = s.open ? 1 : 0; this.b[o + 1] = s.rungBy === null ? -1 : Math.max(s.rungAge, 0); this.b[o + 2] = s.rungBy ?? -2; this.b[o + 3] = s.owner ?? -9;
      this.c[o] = s.missedAge; this.c[o + 1] = s.seed.rose ? 1 : 0; this.c[o + 2] = s.ride; this.c[o + 3] = kind === 2 ? near(s) : 0;
      this.d[o] = pr; this.d[o + 1] = this.fade[i]!; this.d[o + 2] = (s.seed.id * 0.618) % 1; 
      // a taken ring which announces itself over many beats is there to teach; in the chambers it comes only just before its light
      if (dt > 0) {
        const was = this.ap[i]!, rate = (s.approach - was) / dt; if (s.owner !== null && s.approach >= 0 && was >= 0 && s.approach < 1 && rate > 0) this.calm[i] = Math.min(1, Math.max(0, this.calm[i]! + (rate < 0.55 ? 2.5 : -5) * dt));
        else if (s.approach < 0) this.calm[i] = 0; this.ap[i] = s.approach;
      }
      this.d[o + 3] = this.calm[i]!;
      if (s.approach < 0 && s.rungBy === null && s.missedAge < 0) this.d[o + 1] = 0;
      if (kind === 1 && s.approach >= 0 && pr < 1) {
        const over = s.missedAge >= 0 ? Math.exp(-s.missedAge * 2) : 1;
        this.u.uArc.value[na]!.set(s.approach, pr, this.fade[i]! * over * (pr > 0.9 ? (1 - pr) * 10 : 1), s.rungBy !== null || s.ride > 0 ? 1 : 0.12);
        this.u.uArc2.value[na]!.set(i, s.owner ?? -9, s.seed.rose ? 1 : 0, 0); na++;
      }
    }
    for (const at of this.at) at.needsUpdate = true;
    this.geo.instanceCount = n; this.arcGeo.instanceCount = na; this.u.uShow.value = show;
    this.group.visible = show > 0.002;
  }
}
