import type { Twist } from './types.ts';

/** k kin, s swift, h heavy, p a pair, z sleeper, X an Other, o a ring closing in with you full, O a larger ring, * a gift in the middle. The next group comes when at most two are left. */
export interface Act { waves: string[]; speed: number; /** 'mirror': said when it begins */ say?: string; /** 'dark': the light you hunt */ light?: { lives: number; style: 'slow' | 'plain' | 'good'; speed: number; /** from how far it shies away */ wary: number } }
export interface Level { name: string; /** the name its best is kept under, if not its number */ key?: string; line: string; twist: Twist; acts: Act[]; /** said at its start; at its last loop; at its end */ first: string[]; last: string[]; end: string }

const END: Act = { waves: [], speed: 0 };
export const LEVELS: Level[] = [
  {
    name: 'First Light', line: 'What you go round becomes you.', twist: 'none', first: [], last: ['Nobody left.', 'Go round once more.'], end: 'There was never an outside.',
    acts: [
      { waves: ['z', 'kk', 'kkk'], speed: 2.5 },
      { waves: ['kkkk', 'kkkkk', 'kkkkkk', 'kkkkkkkk'], speed: 2.5 },
      { waves: ['o', 'kkkkks', 'kkkkkkss'], speed: 2.9 },
      { waves: ['pkkk', 'hkkkkkk', 'pphkkks'], speed: 3.3 },
      { waves: ['kkkkkkkkkss', '*', 'O', 'hppkkkkkks', 'hkkkkkkkkkkkkss'], speed: 3.45 },
      END,
    ],
  },
  {
    name: 'Night', line: 'You see by your own light.', twist: 'night', first: ['You see by your own light.', 'Every loop lights up the dark.'], last: ['Nobody left in the dark.', 'Go round once more.'], end: 'The dark was you, not looking.',
    acts: [
      { waves: ['kkk', 'kkkkk'], speed: 2.9 },
      { waves: ['kkkkkk', 'kkkkkkk', 'kkkkkkks'], speed: 3.1 },
      { waves: ['o', 'kkkkkkss', 'kkkkkkkkss'], speed: 3.35 },
      { waves: ['ppkkkk', 'hkkkkkkss', 'pphkkkkkss'], speed: 3.65 },
      { waves: ['kkkkkkkkkksss', '*', 'O', 'hppkkkkkkkss', 'hhkkkkkkkkkkkksss'], speed: 3.85 },
      END,
    ],
  },
  {
    name: 'The Well', line: 'Everything bends towards the dark.', twist: 'well', first: ['Everything bends here.', 'Do not fall in.'], last: ['Only the dark is left.', 'Go round it.'], end: 'Nothing can fall out of you.',
    acts: [
      { waves: ['kkkk', 'kkkkkk'], speed: 2.6 },
      { waves: ['kkkkkk', 'kkkkkkks', 'kkkkkkkkk'], speed: 2.75 },
      { waves: ['o', 'kkkkkkkss', 'kkkkkkkkss'], speed: 2.9 },
      { waves: ['ppkkkkk', 'hhkkkkkks', 'pphkkkkkss'], speed: 3.15 },
      { waves: ['kkkkkkkkkksss', '*', 'O', 'hpppkkkkkkss', 'hhkkkkkkkkkkkksss'], speed: 3.3 },
      END,
    ],
  },
  {
    name: 'The Other', line: 'Somebody goes round you.', twist: 'other', first: [], last: ['Only the two of you are left.', 'Go round each other.'], end: 'There was never another.',
    acts: [
      { waves: ['kkkk', 'kkkkkk'], speed: 3.0 },
      { waves: ['Xkkkk', 'kkkkkkkss', 'Xkkkkkkk'], speed: 3.3 },
      { waves: ['o', 'Xkkkkkkss', 'kkkkkkkkkkss'], speed: 3.6 },
      { waves: ['Xppkkkk', 'Xhkkkkkkss', 'XXkkkkkk'], speed: 4.1 },
      { waves: ['kkkkkkkkkkkksss', '*', 'OX', 'Xhppkkkkkkss', 'XXhkkkkkkkkkksss'], speed: 4.4 },
      END,
    ],
  },
  {
    name: 'No Edge', line: 'Leave on one side, arrive on the other.', twist: 'edge', first: ['There is no edge.', 'Fly straight on, and you meet yourself.'], last: ['Nobody left.', 'Fly on until you meet yourself.'], end: 'Every way out led back in.',
    acts: [
      { waves: ['kk', 'kkk'], speed: 2.8 },
      { waves: ['kkkk', 'kkkkk', 'kkkkks'], speed: 3.3 },
      { waves: ['o', 'kkkkks', 'kkkkkkss'], speed: 3.8 },
      { waves: ['pkkk', 'hkkkks', 'ppkkkss'], speed: 4.1 },
      { waves: ['kkkkkkkss', '*', 'O', 'hpkkkkss', 'hkkkkkkkksss'], speed: 4.5 },
      END,
    ],
  },
  {
    name: 'Still', line: 'Time moves when you move.', twist: 'still', first: ['Time moves when you move.', 'Stillness runs out. Whom you take gives it back.'], last: ['Nobody left.', 'Be still.'], end: 'There was only ever now.',
    acts: [
      { waves: ['kkkkk', 'kkkkkkk'], speed: 4.5 },
      { waves: ['kkkkkkkks', 'kkkkkkkkss', 'kkkkkkkkkkss'], speed: 5.2 },
      { waves: ['o', 'kkkkkkkkssss', 'kkkkkkkkkkkkssss'], speed: 5.9 },
      { waves: ['ppkkkkkkss', 'hhkkkkkkkkssss', 'ppphkkkkkkssss'], speed: 6.6 },
      { waves: ['kkkkkkkkkkkkkkssssss', '*', 'O', 'hhpppkkkkkkssss', 'hhkkkkkkkkkkkkkkssssss'], speed: 7.2 },
      END,
    ],
  },
  {
    name: 'The Mirror', key: 'mirror', line: 'You are two lights at once.', twist: 'mirror', first: ['You are both of these lights.', 'Half a circle is enough.'], last: [], end: 'There was only one of you.',
    acts: [
      { waves: ['zzz', 'kkkk', 'kkkkk', 'kkkkkk', 'kkkkkkk', 'kkkkkkkk'], speed: 2 },
      { waves: ['kkkks', 'ppkk', 'kkkkkkk', 'kkkkkss', 'pppk', 'ppkkkkss'], speed: 2.2, say: 'Round 2 of 3. Sharp ones, and pairs.' },
      { waves: ['hkkkkk', 'O', 'hppkkks', 'kkkkkkkk', 'kkkkkkss', 'hhpkkkkkss'], speed: 2.35, say: 'Round 3 of 3. They close in on both of you.' },
    ],
  },
  {
    name: 'Larger', line: 'Whom you take makes you larger.', twist: 'scale', first: ['You are a grain of dust.', 'Whom you take makes you larger.'], last: ['Only one is left, and it is everything.', 'Go round it.'], end: 'The largest was the smallest.',
    acts: [{ waves: [], speed: 2.2 }, { waves: [], speed: 2.25 }, { waves: [], speed: 2.75 }, { waves: [], speed: 3.6 }, { waves: [], speed: 4.3 }, END],
  },
];
/** Not in the list: only by address (?level=8), opened by nothing and opening nothing. */
export const TRIALS: Level[] = [
  {
    name: 'The Dark', line: 'This time you are all of them.', twist: 'dark', first: ['This time you are all of them.', 'Touch the light.'], last: ['Nobody hunts any more.', 'Let it go round you.'], end: 'It was you, both times.',
    acts: [
      { waves: ['kkkkkkkk'], speed: 4.2, light: { lives: 1, style: 'slow', speed: 0.6, wary: 0.3 } },
      { waves: ['kkkkkkkkkk'], speed: 4.3, light: { lives: 2, style: 'slow', speed: 0.66, wary: 0.4 } },
      { waves: ['kkkkkkkkkkk'], speed: 4.4, light: { lives: 3, style: 'slow', speed: 0.72, wary: 0.5 } },
      { waves: ['kkkkkkkkkkkh'], speed: 4.5, light: { lives: 4, style: 'slow', speed: 0.82, wary: 0.7 } },
      { waves: ['kkkkkkkkkkkkh'], speed: 4.6, light: { lives: 5, style: 'plain', speed: 0.86, wary: 0.8 } },
      { waves: ['kkkkkkkkk'], speed: 4.0, light: { lives: 1, style: 'plain', speed: 0.5, wary: 0 } },
    ],
  },
];
/** the levels, then the trials */
export const levelAt = (n: number): Level => (n < LEVELS.length ? LEVELS[n]! : TRIALS[n - LEVELS.length]!);
/** whose music it has, as an index into the scores of audio/: they are in the order of the first eight levels, The Dark still at 6. The Mirror has none of its own and sounds like First Light. */
export const scoreOf = (n: number): number => { const t = levelAt(n).twist; return t === 'mirror' ? 0 : t === 'dark' ? 6 : n; };
/** how far its music has come in an act: The Mirror has three, which climb through all that First Light has */
export const musicOf = (n: number, act: number): number => (levelAt(n).twist === 'mirror' ? [0, 2, 4][act] ?? 4 : act);
export const TRIED = LEVELS.length + TRIALS.length - 1;
/** 'Larger': what you are in each act, and how large, as a power of ten in metres at its start; the last is where it ends */
export const SCALES = [{ name: 'a grain of dust', ten: -5 }, { name: 'a stone', ten: -1 }, { name: 'a moon', ten: 6 }, { name: 'a star', ten: 9 }, { name: 'a galaxy', ten: 20 }, { name: 'everything', ten: 26 }];
