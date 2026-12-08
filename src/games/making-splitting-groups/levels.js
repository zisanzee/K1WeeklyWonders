// levels.js
// Making & Splitting Groups (Captain Nova's Cargo Split) — pure round logic.
//
// No Phaser, no DOM, no React: every function here is plain data in, plain data
// out, so the Vitest suite can pin the round plan and the split rules without a
// canvas. The scene imports these and never re-derives any of it.
//
// The mechanic is carried over from the React version UNCHANGED:
//   • 10 rounds in three phases.
//   • Rounds 1-3  ('free')   — split the cargo between the two rockets any way.
//   • Rounds 4-5  ('half')   — split it evenly; Red and Blue must match.
//   • Rounds 6-10 ('target') — load a specific pair, e.g. Red 1 / Blue 3.
// Totals stay inside 1-5, the friendly number-bond range for K1.

export const TOTAL_ROUNDS = 10;

// Any two-way split.
export const FREE_TOTALS = [3, 4, 5];

// Only 2 and 4 split evenly into two non-empty groups inside 1-5.
export const HALF_TOTALS = [2, 4];

// Target-split rounds as [targetA, targetB] pairs. Only totals 2-5 fit: a
// total of 1 cannot fill both rockets. To reach 5 rounds without repeating a
// *combo*, total 4 is reused once with a different split (1+3, then 2+2).
export const TARGET_PAIRS = [
  [1, 1],
  [1, 2],
  [1, 3],
  [2, 3],
  [2, 2],
];

// The spelled numerals used on the mission card, in 1..5 order. Capitalised
// because they are read on screen, never spoken (the voice clips are numbers).
export const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five'];

export const CARGO_TYPES = [
  { key: 'alien', emoji: '👽', name: 'aliens' },
  { key: 'star', emoji: '⭐', name: 'stars' },
  { key: 'moonrock', emoji: '🪨', name: 'moon rocks' },
  { key: 'comet', emoji: '☄️', name: 'comets' },
  { key: 'ufo', emoji: '🛸', name: 'mini UFOs' },
  { key: 'planet', emoji: '🪐', name: 'mini planets' },
];

// The three coloured words the mission card highlights. Kept next to the logic
// because BOTH the card and the feedback line name them.
export const TEAM = {
  red: { label: 'Red Rocket', short: 'Red', color: '#e11d48' },
  blue: { label: 'Blue Rocket', short: 'Blue', color: '#2563eb' },
};

export function modeForRound(index) {
  if (index < 3) return 'free';
  if (index < 5) return 'half';
  return 'target';
}

// Totals are chosen from friendly 1-5 values and kept as distinct as possible
// within each phase so the game stays varied and predictable.
export function totalForRound(index, mode) {
  if (mode === 'free') return FREE_TOTALS[index];
  if (mode === 'half') return HALF_TOTALS[index - 3];
  const [a, b] = TARGET_PAIRS[index - 5];
  return a + b;
}

/**
 * One round: which cargo, how much, where it is heading, and the pieces.
 *
 * `rng` is injectable purely so tests can pin a run; it defaults to Math.random
 * and the call order matches the React original (cargo pick, then one rotation
 * draw per item).
 */
export function generateRound(index, prevCargoKey, rng = Math.random) {
  const pool = CARGO_TYPES.filter((c) => c.key !== prevCargoKey);
  const list = pool.length ? pool : CARGO_TYPES;
  const cargo = list[Math.floor(rng() * list.length)];

  const mode = modeForRound(index);
  const total = totalForRound(index, mode);

  let targetA = null;
  let targetB = null;
  if (mode === 'half') {
    targetA = total / 2;
    targetB = total / 2;
  } else if (mode === 'target') {
    [targetA, targetB] = TARGET_PAIRS[index - 5];
  }

  const items = Array.from({ length: total }, (_, i) => ({
    // Deterministic id: the scene rebuilds every item each round, so a stable
    // id is all it needs, and a random one made the tests unrepeatable.
    id: `r${index}-${i}`,
    location: 'pool',
    // A small tilt so the pile looks thrown together rather than gridded.
    // A NUMBER, not the React string — Phaser wants degrees as a number.
    rotation: Number((rng() * 20 - 10).toFixed(1)),
  }));

  return { index, mode, cargo, total, targetA, targetB, items };
}

// The instruction shown on the mission card. This was the spoken line in the
// React version; the sentence is unchanged so the words a child HEARS described
// are the words they now READ.
export function missionSpeech(round) {
  if (round.mode === 'free') {
    return `Split the ${round.total} ${round.cargo.name} between the two rockets, any way you like!`;
  }
  if (round.mode === 'half') {
    return `Split the ${round.total} ${round.cargo.name} evenly. Red and Blue need the same amount!`;
  }
  return `Load ${round.targetA} into Red, and ${round.targetB} into Blue!`;
}

// The card's short caption, split so the rocket names can be colour-coded.
// Shape: an array of LINES, each an array of { text, team?, bold? } segments.
export function missionLines(round) {
  if (round.mode === 'free') {
    return [[{ text: `Split the ${round.cargo.name} any way you like!` }]];
  }
  if (round.mode === 'half') {
    return [
      [{ text: `Split the ${round.cargo.name} evenly!` }],
      [
        { text: 'The ' },
        { text: TEAM.red.short, team: 'red', bold: true },
        { text: ' and ' },
        { text: TEAM.blue.short, team: 'blue', bold: true },
        { text: ' rockets need the same amount!' },
      ],
    ];
  }
  return [
    [
      { text: `${TEAM.red.short} needs ` },
      { text: `${NUMBER_WORDS[round.targetA - 1]}`, team: 'red', bold: true },
      { text: `, ${TEAM.blue.short} needs ` },
      { text: `${NUMBER_WORDS[round.targetB - 1]}`, team: 'blue', bold: true },
      { text: '!' },
    ],
  ];
}

/**
 * Judgement for one Check tap.
 *
 * Order matters and is the React original's: an unplaced piece is always the
 * first thing to fix, because it means the child is not finished rather than
 * wrong.
 */
export function evaluateSplit({ mode, targetA, targetB, leftCount, rightCount, poolCount }) {
  if (poolCount > 0) return { type: 'incomplete', poolCount };

  if (mode === 'free') {
    // "Any way you like" still means both rockets get something — otherwise the
    // group has been moved, not split.
    if (leftCount === 0 || rightCount === 0) return { type: 'empty-side' };
    return { type: 'success' };
  }

  if (mode === 'half') {
    if (leftCount !== rightCount) return { type: 'uneven' };
    return { type: 'success' };
  }

  // 'target' — each rocket's goal is specific, so the match must be exact
  // rather than either-order.
  if (leftCount !== targetA || rightCount !== targetB) return { type: 'mismatch' };
  return { type: 'success' };
}

// The toast shown above the Check button. Wording is the React original's.
export function feedbackMessage(round, feedback) {
  switch (feedback?.type) {
    case 'incomplete':
      return `🛰️ ${feedback.poolCount} more cargo to place!`;
    case 'empty-side':
      return '🚀 Every rocket needs at least one!';
    case 'uneven':
      return '⚖️ Not even yet — keep balancing!';
    case 'mismatch':
      return `Try Red ${round.targetA} and Blue ${round.targetB}!`;
    default:
      return '';
  }
}

// The success card's line: the whole point of the round in one sentence.
export function splitSummary(round, leftCount, rightCount) {
  return `${round.total} can be split into ${leftCount} and ${rightCount}!`;
}

export function successHeadline(streak) {
  return streak >= 3 ? 'On a streak!' : 'Blast off!';
}

export function successEmoji(streak) {
  return streak >= 3 ? '🌟' : '🚀';
}

// Clamp helper shared by the scene's balance tilt (kept here so the scene has
// no local maths to drift).
export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function countAt(items, location) {
  let n = 0;
  for (const it of items) if (it.location === location) n += 1;
  return n;
}
