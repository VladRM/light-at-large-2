/** The instruments of voices.ts, one buffer every third semitone, repitched in between: any key needs the same few buffers. */
import { renderSteps } from '../../audio/voices';
import type { Timbre } from '../../audio/voices';

const SR = 48000;
const RANGE: [Timbre, number, number][] = [ // in the order in which they are needed
  ['soft', 45, 90], ['marimba', 54, 84], ['pluck', 54, 96], ['celesta', 60, 99], ['harp', 48, 90], ['you', 45, 84], ['choir', 51, 84],
  ['tick', 81, 84], ['pbass', 33, 63], ['string', 30, 57], ['spark', 66, 99], ['epiano', 36, 72],
];
const near = (m: number) => Math.round(m / 3) * 3;

export class Sampler {
  private buffers = new Map<string, AudioBuffer>();
  private queue: [Timbre, number][] = RANGE.flatMap(([t, a, b]) => { const o: [Timbre, number][] = []; for (let m = near(a); m <= near(b); m += 3) o.push([t, m]); return o; });
  private work: { key: string; gen: ReturnType<typeof renderSteps> } | null = null;
  get size() { return this.buffers.size; }
  get left() { return this.queue.length; }

  /** buffer and playback rate */
  get(t: Timbre, midi: number): [AudioBuffer, number] {
    const m = near(midi), key = t + m;
    let b = this.buffers.get(key);
    if (!b) {
      const gen = this.work?.key === key ? this.work.gen : renderSteps(t, m, SR);
      if (this.work?.key === key) this.work = null;
      for (;;) { const s = gen.next(); if (s.done) { b = this.store(key, s.value); break; } }
    }
    return [b, 2 ** ((midi - m) / 12)];
  }

  private store(key: string, d: Float32Array<ArrayBuffer>): AudioBuffer {
    const b = new AudioBuffer({ length: d.length, sampleRate: SR, numberOfChannels: 1 });
    b.copyToChannel(d, 0); this.buffers.set(key, b); return b;
  }

  /** Render ahead for about `ms`; needs no running context, so it already works behind the title. */
  warm(ms: number): void {
    const until = performance.now() + ms;
    do {
      if (!this.work) {
        const n = this.queue.shift(); if (!n) return;
        const key = n[0] + n[1];
        if (!this.buffers.has(key)) this.work = { key, gen: renderSteps(n[0], n[1], SR) };
        continue;
      }
      const s = this.work.gen.next();
      if (s.done) { this.store(this.work.key, s.value); this.work = null; }
    } while (performance.now() < until);
  }
}
