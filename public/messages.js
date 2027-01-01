// The wishes guests can open: a small fortune for the year, then a twist. Keep each one to 60 characters or fewer.
export const messages = [
  'This year, your food arrives first. Every single time.',
  'A long-lost friend will text. So will their dog.',
  'May your phone stay at 100% and your worries at 2%.',
  'You will finally win an argument with a printer.',
  'Great fortune awaits. It is in your other jacket.',
  'A big yes is heading your way. Clear some space.',
  'May every queue you join become the fast one.',
  'This year you get the last dumpling, guilt-free.',
  'Your next big idea will arrive in the shower.',
  'May your plans make it out of the group chat.',
  'Love is coming. It is just looking for parking.',
  'You will be right this year. Try to act surprised.',
  'A tiny risk will pay off big. Send the message.',
  'May someone save you a seat wherever you go.',
  'An email will find you well. A first in history.',
  'New year, same you. The universe says great choice.',
  'May your leave be approved before you hit send.',
  'Expect joy this year. It already has your address.',
  'May you laugh so hard the photo comes out blurry.',
  'This year, your “on the way” will actually be true.',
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
