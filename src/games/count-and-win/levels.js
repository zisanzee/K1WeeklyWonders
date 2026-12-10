// levels.js
// Count & Win! (Harvest Challenge) — pure round logic.
//
// No Phaser, no DOM, no React: plain functions over plain data so the Vitest
// suite can pin the round structure without a canvas.
//
// The mechanic:
//   • 10 rounds, one per target number 1..10 (shuffled once per run).
//   • Half the rounds show the target as a NUMERAL, half as a NUMBER WORD.
//   • Each round scatters `target + 2..4` items in the orchard. The child fills
//     the basket with the target amount and taps Check.
//
// THERE IS ONE PROMPT, not two. The farmer card and the instruction card used to
// print the same sentence one above the other, which read as a rendering bug.
// farmerPrompt() is now the only sentence in the game: it is shown once, under
// the farmer, and restates what the number block beside him already shows.

export const TOTAL_ROUNDS = 10;

// Indexed by the count, so NUMBER_WORDS[7] === 'seven'.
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

/**
 * The harvest sets: FRUIT and VEGETABLES only.
 *
 * This used to carry animals and toys as well, which made the game read as three
 * unrelated games — a child counting puppies was not doing a harvest. Every entry
 * is now something a farm actually grows, so the orchard framing holds for the
 * whole run.
 *
 * EVERY ITEM CARRIES BOTH FORMS. `name` is the plural and `one` the singular,
 * because round 1 always asks for exactly ONE of something: with only a plural
 * the prompt read "Farmer Finn needs one strawberries", which is simply wrong
 * English and is on screen for the game's very first round.
 *
 * Items that are the same either way (corn) or that have no sensible singular
 * (peas, grapes) simply repeat the plural in `one`, so the sentence always parses.
 */
// EVERY EMOJI CARRIES ITS CODE POINT IN A COMMENT, and levels.test.js pins them.
//
// These were previously written from memory and FOUR were wrong: the cucumber slot
// held a leafy green, "garlic" held an onion, "lemons" held a pineapple, and "peas"
// held a bell pepper. Guessing a surrogate pair is not something you can see in
// review, so each one is now named by its code point and tested.
//
// Every glyph below is from Emoji 3.0 or earlier except garlic (12.0), so none of
// them can render as a tofu box on an older school tablet.
export const CATEGORIES = [
  {
    key: 'fruit',
    label: 'Fruit',
    items: [
      // `itemKey` IS THE AUDIO KEY STEM: the spoken clip is `prompt-<itemKey>`.
      // It is deliberately separate from `name`, so renaming the on-screen plural
      // can never silently detach a recorded clip, and a clip that does not exist
      // yet simply leaves that round unvoiced rather than mis-voiced.
      { itemKey: 'apples', emoji: '\uD83C\uDF4E', name: 'apples', one: 'apple' }, // U+1F34E red apple
      { itemKey: 'bananas', emoji: '\uD83C\uDF4C', name: 'bananas', one: 'banana' }, // U+1F34C banana
      { itemKey: 'oranges', emoji: '\uD83C\uDF4A', name: 'oranges', one: 'orange' }, // U+1F34A tangerine
      { itemKey: 'strawberries', emoji: '\uD83C\uDF53', name: 'strawberries', one: 'strawberry' }, // U+1F353 strawberry
      { itemKey: 'peaches', emoji: '\uD83C\uDF51', name: 'peaches', one: 'peach' }, // U+1F351 peach
      { itemKey: 'lemons', emoji: '\uD83C\uDF4B', name: 'lemons', one: 'lemon' }, // U+1F34B lemon
    ],
  },
  {
    key: 'vegetable',
    label: 'Veggies',
    items: [
      { itemKey: 'carrots', emoji: '\uD83E\uDD55', name: 'carrots', one: 'carrot' }, // U+1F955 carrot
      { itemKey: 'tomatoes', emoji: '\uD83C\uDF45', name: 'tomatoes', one: 'tomato' }, // U+1F345 tomato
      { itemKey: 'cucumbers', emoji: '\uD83E\uDD52', name: 'cucumbers', one: 'cucumber' }, // U+1F952 cucumber (NOT U+1F96C, a leafy green)
      { itemKey: 'eggplants', emoji: '\uD83C\uDF46', name: 'eggplants', one: 'eggplant' }, // U+1F346 aubergine
      { itemKey: 'potatoes', emoji: '\uD83E\uDD54', name: 'potatoes', one: 'potato' }, // U+1F954 potato
    ],
  },
];

/**
 * The item's name for a given amount: singular at exactly one, plural otherwise.
 *
 * English only distinguishes the two, so this is the whole rule — and it is the
 * one place it lives, shared by the prompt and the success card.
 */
export function itemName(item, count) {
  return count === 1 ? item.one : item.name;
}

/**
 * The ORDERED list of audio keys that speaks a round's prompt:
 *
 *   "Farmer Finn needs"  ->  the number word  ->  the item
 *
 * Returned as keys only — this module has no Phaser dependency, so it cannot know
 * which clips actually downloaded. The voice player skips any key the cache does
 * not have, which is what lets a round whose item clip is missing still speak
 * "... needs three" instead of going silent or stalling mid-sentence.
 *
 * Keys follow the two shared naming schemes and must stay in step with assets.js:
 *   prompt-farmer-finn-needs   this game's phrase clip
 *   voice-<word>               the shared number words (@/phaser/common/numbersVoice)
 *   prompt-<itemKey>           this game's per-item clip
 */
export function promptClips(round) {
  const numberWord = NUMBER_WORDS[round.target];
  const numberKey = numberWord && round.target >= 1 ? `voice-${numberWord}` : null;

  // The item clip is only spoken at ONE or MORE, never at zero — and the target is
  // always 1..10, so there is no zero case to guard against here.
  const itemKey = round.item.itemKey ? `prompt-${round.item.itemKey}` : null;

  return ['prompt-farmer-finn-needs', numberKey, itemKey].filter(Boolean);
}

// Where an item is. The basket is the only scored location; a round's items all
// start in the orchard.
export const ORCHARD = 'pool';
export const BASKET = 'basket';

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The run's round plan: every target 1..10 exactly once, with the display format
 * split 5/5 between numeral and word and shuffled so the ramp does not alternate
 * predictably.
 */
export function generateRoundPlan() {
  const numbers = shuffle(Array.from({ length: TOTAL_ROUNDS }, (_, i) => i + 1));
  const formats = shuffle([
    ...Array(TOTAL_ROUNDS / 2).fill('numeral'),
    ...Array(TOTAL_ROUNDS / 2).fill('word'),
  ]);
  return numbers.map((target, i) => ({ target, format: formats[i] }));
}

/**
 * One round's data.
 *
 * `prevCategoryKey` keeps two consecutive rounds from using the same set, so the
 * orchard visibly changes; it is dropped when there is only one set to choose
 * from (which would otherwise loop forever).
 *
 * IDs are derived from the round index and the item's position, so they are
 * unique within a round and reproducible.
 */
export function generateRound(roundIndex, prevCategoryKey, target, format) {
  const pool =
    CATEGORIES.length > 1 ? CATEGORIES.filter((c) => c.key !== prevCategoryKey) : CATEGORIES;
  const category = pool[Math.floor(Math.random() * pool.length)];
  const item = category.items[Math.floor(Math.random() * category.items.length)];

  // 2..4 decoys beyond the target: enough that the child must count rather than
  // take everything, but never so many that the orchard grid overflows.
  const extra = 2 + Math.floor(Math.random() * 3);
  const poolCount = target + extra;

  const items = Array.from({ length: poolCount }, (_, i) => ({
    id: `r${roundIndex}-${i}`,
    location: ORCHARD,
    // A small, stable-looking tilt so the scatter reads as "picked and dropped"
    // rather than as a printed grid. Stored as a number, not a string.
    //
    // CAPPED AT 6 DEGREES, which is not purely cosmetic: the piece's hit rect is
    // its whole 82px card, and the tiles sit on a 92px pitch. A rotation grows a
    // square's bounding box to size * (cos a + sin a), so 6 deg gives
    // 82 * 1.10 = 90.1 — still inside the pitch, leaving a clear gap between
    // neighbouring drag targets. At 8 deg it would be 92.6 and two targets would
    // overlap, so one piece would steal its neighbour's gesture.
    rotation: Math.round((Math.random() * 12 - 6) * 10) / 10,
  }));

  return { category, item, target, format, items };
}

/** How many items sit in `location`. */
export function countAt(items, location) {
  return items.filter((it) => it.location === location).length;
}

/**
 * Moves one item to `location` and returns a NEW items array.
 *
 * A new array is what makes the state machine reviewable: the scene never mutates
 * the round it is rendering, so a stale view cannot disagree with the data. An
 * item already in the destination is a no-op, returned unchanged.
 */
export function moveItem(items, id, location) {
  const current = items.find((it) => it.id === id);
  if (!current || current.location === location) return items;
  return items.map((it) => (it.id === id ? { ...it, location } : it));
}

/**
 * The Check result for a basket holding `basketCount`.
 *
 * Returns null when the count is right, otherwise the direction and the size of
 * the correction plus the sentence the toast shows.
 */
export function feedbackFor(basketCount, target) {
  if (basketCount === target) return null;
  if (basketCount > target) {
    const diff = basketCount - target;
    return { over: true, diff, message: `Too many! Take out ${diff} \uD83E\uDDFA` };
  }
  const diff = target - basketCount;
  return { over: false, diff, message: `Add ${diff} more! \u2B50` };
}

/** The target as it should be READ: a numeral in numeral rounds, else a word. */
export function targetLabel(round) {
  return round.format === 'word' ? NUMBER_WORDS[round.target] : String(round.target);
}

/**
 * "Farmer Finn needs three apples" — THE ONLY PROMPT IN THE GAME.
 *
 * Shown once, in the band under the farmer and the number. It deliberately has no
 * emoji suffix and no exclamation mark: the number block beside it already shows
 * the same amount as a numeral and a tally, so the sentence's job is to say WHO is
 * asking and WHICH thing, not to shout.
 */
export function farmerPromptParts(round) {
  return {
    before: 'Farmer Finn needs',
    // The amount, in whichever form this round asks for (numeral or word). The
    // scene renders THIS piece larger, in its own colour, with an outline, so the
    // number is the thing a child's eye lands on when the prompt appears.
    value: targetLabel(round),
    after: itemName(round.item, round.target),
  };
}

/**
 * "Farmer Finn needs three apples" — the whole sentence as one string.
 *
 * Derived from farmerPromptParts() so the plain string and the three styled pieces
 * the scene draws can never drift apart.
 */
export function farmerPrompt(round) {
  const { before, value, after } = farmerPromptParts(round);
  return `${before} ${value} ${after}`;
}

/** "You counted three apples 🍎" — the success card's sentence. */
export function successLine(round) {
  return `You counted ${targetLabel(round)} ${itemName(round.item, round.target)} ${round.item.emoji}`;
}

/** A three-in-a-row earns a bigger headline and a star instead of a party popper. */
export function successHeadline(streak) {
  return streak >= 3 ? 'On a streak!' : 'Perfect!';
}

export function successEmoji(streak) {
  return streak >= 3 ? '\uD83C\uDF1F' : '\uD83C\uDF89';
}

/** The completion card's headline. */
export function completionTitle(playerName) {
  return `Amazing counting, ${playerName}!`;
}

/** "5 out of 10 stars" — the completion card's subtitle. */
export function starsTemplate(stars, total) {
  return `You earned ${stars} out of ${total} stars`;
}
