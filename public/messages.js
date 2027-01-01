// The notes guests can open. Keep each one to 60 characters or fewer.
export const messages = [
  'You make hello look easy.',
  'Someone still smiles about your last text.',
  'Your people get you. Even the typos.',
  'Good company looks a lot like you.',
  'Your way works. It always did.',
  'There are many ways to say hi. Yours is a good one.',
  'You had them at the first emoji.',
  'This note picked you on purpose.',
  'You and this booth just clicked.',
  'Understood. Completely. No follow-up questions.',
  'Some people brighten a whole chat. Hi, it’s you.',
  'Your group chat is lucky to have you.',
  'Same page, same joke, same time. Lovely.',
  'Inside jokes count as a love language.',
  'You can say a lot with one eyebrow.',
  'Nobody does you better. We checked.',
  'There’s no wrong way to start a good chat.',
  'You bring the plot twist and the snacks.',
  'The best part of today has your face on it.',
  'Between you and me, you’re the good part.',
];

let deck = [];
let last;

// Deals every message once before any repeats, and never the same one twice in a row.
export function nextMessage(random = Math.random) {
  if (!deck.length) {
    deck = [...messages];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    if (deck.at(-1) === last) deck.reverse();
  }
  last = deck.pop();
  return last;
}
