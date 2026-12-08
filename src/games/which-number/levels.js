// levels.js
// Which Number? (Ollie's Number Reef) — pure round logic.
//
// No Phaser, no DOM, no React: everything here is a plain function over plain
// data so the Vitest suite can pin it without a canvas. The scene imports
// buildRounds' building blocks and never re-derives any of it.
//
// The mechanic (carried over from the React version unchanged):
//   • 15 rounds in three 5-round blocks.
//   • Block 0 shows the reference as a NUMERAL and spells only the highlighted
//     number on the slider; block 1 spells every slider number; block 2 spells
//     only the highlighted one again (hardest spelling load, saved for last).
//   • Each round asks for the number just before or just after the reference
//     and offers three spelled answers: the correct one, the wrong-direction
//     trap (before/after swapped) and the reference itself (the classic "just
//     repeat the number I said" trap), with a random stand-in near the edges.

export const TOTAL_ROUNDS = 15;

// Rounds are grouped into blocks of five; the block decides the level theme,
// whether the prompt is a numeral, and how many slider numbers are spelled out.
export const BLOCK_SIZE = 5;

export const MIN_NUM = 1;
export const MAX_NUM = 10;

// How many numbers the slider shows at once. The highlighted number is kept
// inside this window (see getWindowStart), so a child never loses sight of the
// number they are on.
export const WINDOW_SIZE = 5;

export const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function getBlockIndex(roundIndex) {
  return Math.floor(roundIndex / BLOCK_SIZE);
}

// The first number in the visible slider window. Clamped so the window is
// always five wide and never runs past 1..10 — which is why the highlighted
// number sits at the left edge early on and at the right edge at the end.
export function getWindowStart(highlighted) {
  return clamp(
    highlighted - Math.floor(WINDOW_SIZE / 2),
    MIN_NUM,
    MAX_NUM - WINDOW_SIZE + 1
  );
}

// Three blocks' worth of before/after types, shuffled within each block so no
// two runs ask the same questions in the same order.
export function buildPlan() {
  const patterns = [
    ['before', 'before', 'before', 'after', 'after'],
    ['before', 'before', 'after', 'after', 'after'],
    ['before', 'before', 'before', 'after', 'after'],
  ];
  return patterns.flatMap((p) => shuffle(p));
}

// The three spelled answers. Deliberately built from the two classic traps
// before falling back to random distractors, so the wrong choices are
// meaningful rather than noise wherever the range allows it.
export function generateOptions(reference, type, correct) {
  const otherDirectionValue = type === 'after' ? reference - 1 : reference + 1;
  const candidates = [];

  if (reference !== correct) candidates.push(reference);
  if (
    otherDirectionValue >= MIN_NUM &&
    otherDirectionValue <= MAX_NUM &&
    otherDirectionValue !== correct
  ) {
    candidates.push(otherDirectionValue);
  }

  let guard = 0;
  while (candidates.length < 2 && guard < 30) {
    guard += 1;
    const rand = randInt(MIN_NUM, MAX_NUM);
    if (rand !== correct && !candidates.includes(rand)) candidates.push(rand);
  }

  const values = shuffle([correct, ...candidates.slice(0, 2)]);
  return values.map((v) => ({ value: v, word: NUMBER_WORDS[v] }));
}

export function generateRound(index, type, prevReference) {
  let reference;
  let attempts = 0;
  // Avoid repeating the previous reference so consecutive rounds do not feel
  // like the same question twice, but never loop forever.
  do {
    reference = type === 'before' ? randInt(2, MAX_NUM) : randInt(MIN_NUM, 9);
    attempts += 1;
  } while (reference === prevReference && attempts < 8);

  const correct = type === 'before' ? reference - 1 : reference + 1;
  const options = generateOptions(reference, type, correct);

  return {
    index,
    type,
    reference,
    correct,
    options,
    promptNumeral: getBlockIndex(index) === 0,
  };
}

// Split into the three pieces the bubble renders (the "before"/"after" keyword
// is coloured differently from the rest), so the scene never has to parse a
// sentence or hard-code word offsets.
export function getPromptParts(round) {
  const refDisplay = round.promptNumeral
    ? String(round.reference)
    : NUMBER_WORDS[round.reference];
  return {
    before: 'What comes right',
    keyword: round.type === 'before' ? 'before' : 'after',
    after: `${refDisplay}?`,
  };
}

export function getSpeechPrompt(round) {
  return `What number comes right ${round.type} ${NUMBER_WORDS[round.reference]}?`;
}

export function getResultMessage(round) {
  const refWord = NUMBER_WORDS[round.reference];
  const correctWord = NUMBER_WORDS[round.correct];
  return round.type === 'before'
    ? `${correctWord} comes right before ${refWord}!`
    : `${correctWord} comes right after ${refWord}!`;
}
