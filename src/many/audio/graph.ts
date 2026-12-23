/** Buses, reverb, echo and limiter: the construction of src/audio/Audio.ts, with a separate way in for the great hits. */
import { renderImpulse, renderSwish } from '../../audio/voices';

export const OPEN = 17000;
export interface Graph {
  /** events */ notes: GainNode;
  /** star hits: past dip and glue */ impact: GainNode; /** the chord over them */ chord: GainNode;
  /** heartbeat: not muffled by the bed's filter */ heart: GainNode;
  pad: GainNode; air: GainNode; bass: GainNode; pulse: GainNode; arp: GainNode; drive: GainNode; line: GainNode;
  padLp: BiquadFilterNode;
  /** closes with danger and slow time */ bedLp: BiquadFilterNode;
  bed: GainNode; duck: GainNode;
  /** the last chord */ one: GainNode; oneLp: BiquadFilterNode;
  dip: GainNode; veil: BiquadFilterNode; out: GainNode;
  /** cents, added to every bed voice */ bend: ConstantSourceNode;
  wave: PeriodicWave[]; bassWave: PeriodicWave[]; airWave: PeriodicWave[]; bodyWave: PeriodicWave;
  swish: Record<'go' | 'fast' | 'dull' | 'breath' | 'whip' | 'air', AudioBuffer>;
}

export function buildGraph(ctx: BaseAudioContext, muted: boolean): Graph {
  const g = (v: number, to?: AudioNode) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
  const filter = (type: BiquadFilterType, f: number, q = 0.5, gain = 0) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = gain; return n; };
  const comp = (threshold: number, ratio: number, attack: number, release: number, knee: number) => {
    const n = ctx.createDynamicsCompressor(); n.threshold.value = threshold; n.ratio.value = ratio; n.attack.value = attack; n.release.value = release; n.knee.value = knee; return n;
  };
  const out = g(muted ? 0 : 1, ctx.destination);
  // last guard: straight up to 0.45, then bends and never passes 0.67 (-3.5 dBFS)
  const clip = ctx.createWaveShaper(), curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) { const x = i / 2048 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.45 ? a : 0.45 + 0.22 * Math.tanh((a - 0.45) / 0.22)); }
  clip.curve = curve; clip.connect(out);
  const limiter = comp(-5, 12, 0.004, 0.2, 5); limiter.connect(g(0.375, clip));
  const low = filter('highpass', 30, 0.6); low.connect(limiter);
  const glue = comp(-22, 2, 0.025, 0.3, 18); glue.connect(low);
  const shelf = filter('highshelf', 3200, 0.5, -3); shelf.connect(glue);
  const veil = filter('lowpass', OPEN, 0.3); veil.connect(shelf);
  const dip = g(1, veil), master = g(1, dip);

  const verb = ctx.createConvolver(); verb.normalize = false; verb.buffer = renderImpulse(ctx); verb.connect(g(0.8, master));
  const toVerb = g(1, verb);
  const echoIn = g(1), dl = ctx.createDelay(2), lp = filter('lowpass', 1500), fb = g(0.3), pan = ctx.createStereoPanner(), dl2 = ctx.createDelay(2), pan2 = ctx.createStereoPanner();
  dl.delayTime.value = dl2.delayTime.value = 0.75 / 1.6; pan.pan.value = -0.45; pan2.pan.value = 0.45;
  echoIn.connect(dl); dl.connect(lp); lp.connect(pan); lp.connect(dl2); dl2.connect(pan2); dl2.connect(fb); fb.connect(dl);
  const echoOut = g(0.5, master); pan.connect(echoOut); pan2.connect(echoOut); echoOut.connect(g(0.35, toVerb));

  const notes = g(1.5, master); notes.connect(g(0.34, toVerb)); notes.connect(g(0.18, echoIn));
  const impact = g(1.5, low); impact.connect(g(0.5, toVerb)); impact.connect(g(0.12, echoIn));
  const chord = g(3.8, low); chord.connect(g(0.4, toVerb)); chord.connect(g(0.14, echoIn));
  const heart = g(1, master);
  const duck = g(1, master), bed = g(0, duck), bedLp = filter('lowpass', 12000, 0.5); bedLp.connect(bed);
  const wet = g(1, toVerb); duck.connect(wet); // the room hangs behind the duck, so it falls away too
  wet.gain.value = 0.42;
  const padLp = filter('lowpass', 600, 0.4); padLp.connect(bedLp);
  const pad = g(0, padLp), air = g(0, bedLp), bass = g(0, bedLp), pulse = g(0, bedLp), arp = g(0, bedLp), drive = g(0, bedLp), line = g(0, bedLp);
  const oneLp = filter('lowpass', 300, 0.4), one = g(0, oneLp); oneLp.connect(master); oneLp.connect(g(0.6, toVerb));
  const bend = ctx.createConstantSource(); bend.offset.value = 0; bend.start();

  const wave = (h: number[], k: number) => ctx.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h.map((x) => x * k)]), { disableNormalization: true });
  const two = (h: number[]) => [wave(h, 1.3), wave(h, 0.5)];
  const air_ = (a: number, b: number, d: number) => { const x = renderSwish(ctx.sampleRate, a, b, d), buf = ctx.createBuffer(1, x.length, ctx.sampleRate); buf.copyToChannel(x, 0); return buf; };
  return {
    notes, impact, chord, heart, pad, air, bass, pulse, arp, drive, line, padLp, bedLp, bed, duck, one, oneLp, dip, veil, out, bend,
    wave: two([0.7, 0.3, 0.16, 0.08, 0.05, 0.025, 0.015]), bassWave: two([0.62, 0.23, 0.08, 0.02]), airWave: two([1]), bodyWave: wave([1, 0.55, 0.3, 0.12, 0.05], 0.7),
    swish: { go: air_(460, 1100, 0.24), fast: air_(620, 1700, 0.2), dull: air_(430, 280, 0.26), breath: air_(170, 250, 1.1), whip: air_(700, 2100, 0.13), air: air_(900, 220, 0.7) },
  };
}
