export const TITLE = { name: 'LIGHT AT LARGE', sub: 'THE ROUND', hint: 'Move, and leap from star to star.' } as const;

export const TEXT = {
  one: {
    light: 'A light comes in through a small hole.',
    leap: 'Click to leap to a star.',
    ring: 'Be there when the ring closes.',
    done: 'Ten seconds. They are not gone.',
  },
  two: {
    rings: 'Two rings. One of you.',
    back: 'Time runs back. What you did stays done.',
    nothing: 'Time runs back. Choose one, and be there.',
    you: 'That is you, going there again. Take the other one.',
    same: 'That one is already yours. The other one needs you.',
    tag: 'you, before',
    off: 'Some stars are far. Leap to yourself first, then to them.',
    there: 'Look. You are already over there.',
    done: 'Neither of you was waiting for the other.',
  },
  three: {
    between: 'Something runs between you and who you were.',
    dark: 'Dark things put out the stars. Cut them with the line.',
    past: 'Fly past the dark thing, so that the line crosses it.',
    done: 'It was never in either of you.',
  },
  four: {
    else: 'Someone else is here.',
    rule: 'Fly with them. You can leap to them, too.',
    know: 'They seem to know where you will be.',
    done: 'They leave by the way you came in.',
  },
  five: {
    same: 'The same ten seconds, from the other end.',
    rule: 'Now you are the other one. What was theirs is yours.',
    you: 'That is you, over there. You look so sure.',
    count: 'They are counting on you.',
    done: 'There was no one else. It was your turn.',
  },
  six: {
    everyone: 'Everyone you have been.',
    line: 'One line, folded until it looked like many.',
    took: (n: string) => `It took ${n} of you.`,
    one: 'There is one of us.',
  },
} as const;

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
export const inWords = (n: number) => WORDS[n] ?? String(n);
