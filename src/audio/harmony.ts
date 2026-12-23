/**
 * The harmony of the round: 16 beats, four chords of four beats.
 *
 * One rule makes every hit safe: in each chamber the melody, the inner pad voices and the echoes only use the
 * chamber's pentatonic set (no semitones, no tritones, so any two notes agree, also when one rings on into the
 * next chord). The bass alone leaves it, far below, and turns the same five notes into maj9, m11 or sus chords.
 */
export interface Chord {
  name: string;
  bass: number;
  pad: number[];
  /** pitch classes a melody note may take over this chord (subset of the chamber's pentatonic) */
  tones: number[];
}
export interface Key { tonic: number; scale: number[]; pent: number[]; chords: Chord[] }

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const D = [2, 4, 6, 9, 11]; // D E F# A B
const G = [7, 9, 11, 2, 4]; // G A B D E
const A = [9, 11, 1, 4, 6]; // A B C# E F#
const c = (name: string, bass: number, pad: number[], tones: number[]): Chord => ({ name, bass, pad, tones });

const FOUR: Chord[] = [
  c('F#m7', 42, [57, 61, 64, 66], [6, 9, 1, 4]),
  c('Dmaj9', 38, [54, 57, 61, 64], [6, 9, 1, 4]),
  c('A/C#', 37, [57, 59, 64, 69], [9, 11, 1, 4]),
  c('E6sus', 40, [54, 57, 59, 64], [4, 6, 9, 11]),
];

export const KEYS: Key[] = [
  { tonic: 62, scale: MAJOR, pent: D, chords: [ // I: home, one step out
    c('Dadd9', 38, [57, 62, 64, 66], [2, 4, 6, 9]),
    c('Gmaj9', 43, [57, 59, 62, 66], [11, 2, 6, 9]),
    c('Bm11', 35, [54, 57, 62, 64], [11, 2, 4, 6]),
    c('A9sus', 33, [57, 59, 62, 64], [9, 11, 2, 4]),
  ] },
  { tonic: 59, scale: MINOR, pent: D, chords: [ // II: the same notes, seen from B minor
    c('Bm7', 35, [54, 57, 62, 66], [11, 2, 6, 9]),
    c('Gmaj9', 43, [57, 59, 62, 66], [11, 2, 6, 9]),
    c('D/F#', 42, [57, 62, 64, 69], [2, 4, 6, 9]),
    c('A9sus', 33, [57, 59, 64, 66], [9, 11, 4, 6]),
  ] },
  { tonic: 64, scale: MINOR, pent: G, chords: [ // III: darker, wider
    c('Em7', 40, [55, 59, 62, 64], [4, 7, 11, 2]),
    c('Cmaj9', 36, [55, 59, 62, 64], [4, 7, 11, 2]),
    c('G/B', 35, [55, 57, 62, 67], [7, 9, 11, 2]),
    c('D11', 38, [55, 57, 62, 64], [2, 4, 7, 9]),
  ] },
  { tonic: 66, scale: MINOR, pent: A, chords: FOUR }, // IV: the other
  { tonic: 66, scale: MINOR, pent: A, chords: [...FOUR].reverse() }, // V: the same twelve seconds, from the other end
  { tonic: 62, scale: MAJOR, pent: D, chords: [ // VI: the home chords of III, IV, II and I, one after the other
    c('Em9/G', 43, [59, 62, 64, 66], [4, 6, 11, 2]),
    c('F#m11', 42, [57, 59, 64, 66], [4, 6, 9, 11]),
    c('Bm11', 35, [57, 62, 64, 66], [11, 2, 4, 6]),
    c('Dadd9', 38, [57, 62, 64, 69], [2, 4, 6, 9]),
  ] },
];

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Chords of a chamber. V played forward (the replay after it) gets the order of IV back. */
export function chordsOf(chamber: number, reversed: boolean): Chord[] {
  const i = mod(chamber, KEYS.length);
  return i === 4 && !reversed ? FOUR : KEYS[i].chords;
}

function snap(pitch: number, tones: number[]): number {
  for (let d = 0; d < 7; d++) {
    if (tones.includes(mod(pitch - d, 12))) return pitch - d;
    if (tones.includes(mod(pitch + d, 12))) return pitch + d;
  }
  return pitch;
}

/** Scale degree -> midi pitch which agrees with the chord. Keeps the contour (never decreasing in degree). */
export function degreePitch(chamber: number, chord: Chord, degree: number): number {
  const k = KEYS[mod(chamber, KEYS.length)];
  const d = Math.round(degree);
  return snap(k.tonic + 12 * Math.floor(d / 7) + k.scale[mod(d, 7)], chord.tones);
}

/** `steps` chord-safe notes above `pitch`: each step is a new, higher note. */
export function climb(chord: Chord, pitch: number, steps: number): number {
  let p = snap(pitch, chord.tones);
  for (let i = 0; i < steps; i++) do p++; while (!chord.tones.includes(mod(p, 12)));
  return p;
}

export const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
