// levels.js
// Comparing Quantities (Teddy's Picnic Adventure) — pure round logic.
//
// No Phaser, no DOM, no React: everything here is a plain function over plain
// data, so the Vitest suite can pin the round structure without a canvas. The
// scene renders whatever this module produces and never re-derives any of it.
//
// THE MECHANIC, carried over from the React original unchanged:
//   • 12 rounds in two halves of six.
//   • First half: compare BASKETS OF OBJECTS. Most rounds ask which basket has
//     more/fewer of the item, one asks which basket matches Teddy's, and one
//     offers three baskets and asks for the most/fewest.
//   • Second half: compare bare NUMERALS — bigger or smaller only, never "same".
//   • Quantities creep closer together as the run progresses, so the early
//     rounds can be solved at a glance and the last ones need real counting.

export const TOTAL_ROUNDS = 12;

// Every emoji below is named by its code point, because a wrong surrogate pair
// is invisible in review and renders as a tofu box on an older school tablet.
//
// EVERY ENTRY IS SOMETHING YOU ACTUALLY PACK FOR A PICNIC. Three earlier entries
// were not: 'teddy bears' (also confusing, because TEDDY is the character asking
// the question — "which basket has more teddy bears?" when a teddy is holding one
// is a muddle), 'flowers' and 'balloons'. They became strawberries, cheese and
// grapes.
//
// The pics must also stay VISUALLY DISTINCT from each other and from the basket:
// the items sit on white stickers over orange wicker, so an orange or a cookie
// blends into the background while a strawberry or a wedge of cheese does not.
// That is why there is no 'orange' or 'pie' here.
export const CATEGORIES = [
  { key: 'apple', emoji: '\uD83C\uDF4E', name: 'apples' }, // U+1F34E red apple
  { key: 'cookie', emoji: '\uD83C\uDF6A', name: 'cookies' }, // U+1F36A cookie
  { key: 'strawberry', emoji: '\uD83C\uDF53', name: 'strawberries' }, // U+1F353 strawberry
  { key: 'cheese', emoji: '\uD83E\uDDC0', name: 'cheese slices' }, // U+1F9C0 cheese wedge
  { key: 'grapes', emoji: '\uD83C\uDF47', name: 'grapes' }, // U+1F347 grapes
  { key: 'watermelon', emoji: '\uD83C\uDF49', name: 'watermelon slices' }, // U+1F349 watermelon
  { key: 'sandwich', emoji: '\uD83E\uDD6A', name: 'sandwiches' }, // U+1F96A sandwich
  { key: 'juice', emoji: '\uD83E\uDDC3', name: 'juice boxes' }, // U+1F9C3 beverage box
];

// ---------------------------------------------------------------------------
// THE ROUND SEQUENCE — four blocks, in a fixed order.
//
// A run always walks these blocks in this order, so the game TEACHES IN STEPS:
// compare two baskets, then match a reference, then pick an extreme, then read
// bare numerals. The order within each block is shuffled, so two runs never ask
// the same questions in the same sequence.
//
// Each block's `types` are BALANCED — the counts are the number of times each
// question is asked, and the array is shuffled as a whole. So rounds 1-4 are
// always exactly two `more` and two `fewer`, never three of one.
//
// `mode` decides how a round RENDERS: 'objects' draws baskets of picnic items,
// 'numerals' draws bare numbers ("Which number is bigger?"). The same `type`
// value means different words in each mode — see getPromptParts().
// ---------------------------------------------------------------------------
export const ROUND_BLOCKS = [
  {
    key: 'compare',
    label: 'More & fewer',
    mode: 'objects',
    types: ['more', 'more', 'fewer', 'fewer'],
  },
  {
    key: 'match',
    label: 'The same number',
    mode: 'objects',
    types: ['same', 'same'],
  },
  {
    key: 'extreme',
    label: 'Most & fewest',
    mode: 'objects',
    types: ['three', 'three'],
  },
  {
    key: 'numerals',
    label: 'Bigger & smaller',
    mode: 'numerals',
    types: ['more', 'more', 'fewer', 'fewer'],
  },
];

// Where the objects->numerals switch happens, derived from the blocks so it can
// never drift from the sequence itself. The HUD draws its divider here.
export const NUMERAL_START_INDEX = ROUND_BLOCKS
  .slice(0, ROUND_BLOCKS.findIndex((b) => b.mode === 'numerals'))
  .reduce((sum, b) => sum + b.types.length, 0);

// The round index at which each BLOCK begins, excluding the first (which starts at
// 0 and needs no divider before it). The HUD draws a hairline at each of these, so
// the progress dots show the four teaching steps rather than one arbitrary split.
export const BLOCK_START_INDICES = (() => {
  const starts = [];
  let cursor = 0;
  ROUND_BLOCKS.forEach((block, i) => {
    if (i > 0) starts.push(cursor);
    cursor += block.types.length;
  });
  return starts;
})();

// Kept as the historical name the scene and tests use for the objects->numerals
// divider position (a subset of BLOCK_START_INDICES).
export const HALF_MARK = NUMERAL_START_INDEX;

// Flattened views of the sequence, useful for tests and for the stats label.
export const OBJECT_ROUND_TYPES = ROUND_BLOCKS
  .filter((b) => b.mode === 'objects')
  .flatMap((b) => b.types);
export const NUMERAL_ROUND_TYPES = ROUND_BLOCKS
  .filter((b) => b.mode === 'numerals')
  .flatMap((b) => b.types);

// Indexed by the number, so NUMBER_WORDS[7] === 'seven'. The spoken clips in
// @/phaser/common/numbersVoice are keyed `voice-<word>`, so this is the bridge
// between a round's count and the clip that says it.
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

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

// THE COUNTING RANGE, and the ONE place it is defined.
//
// Every generator below is bounded by these two values, and GRID_SHAPES has an
// entry for every count in between. A count outside this range has no drawer, so
// the renderer could not lay it out — that is why the guards in generateRound()
// clamp to MIN_COUNT..MAX_COUNT rather than to some ad-hoc fallback.
export const MIN_COUNT = 1;
export const MAX_COUNT = 10;

// Teddy's basket is a SEPARATE, narrower range. It never holds a single item
// (matching a pile of one teaches nothing) and it goes up to the top of the
// range so the matching task stays interesting.
export const REFERENCE_MIN = 3;
export const REFERENCE_MAX = MAX_COUNT;

/**
 * How hard round `index` is. The quantity ceiling rises across the run while the
 * minimum gap between the two amounts shrinks, which is what turns "obvious at a
 * glance" into "you have to count".
 *
 * The ceiling tops out at MAX_COUNT (10), not 9: the whole game teaches 1-10, and
 * a ceiling of 9 left the hardest rounds unable to show the number they were
 * aiming at.
 */
export function difficultyForRound(index) {
  const progress = index / (TOTAL_ROUNDS - 1);
  const maxCount = clamp(Math.round(4 + progress * 6), 4, MAX_COUNT);
  const minDiff = progress > 0.6 ? 1 : progress > 0.3 ? 2 : 3;
  const maxDiff = minDiff + 2;
  return { maxCount, minDiff, maxDiff };
}

/**
 * Attaches one entry per item to a basket. `rotation` is a small tilt so a
 * basket reads as a handful of loose things rather than a printed grid.
 */
export function withItems(basket) {
  const items = Array.from({ length: basket.count }, (_, i) => ({
    id: `${basket.id}-${i}`,
    rotation: Math.round((Math.random() * 16 - 8) * 10) / 10,
  }));
  return { ...basket, items };
}

/**
 * The run's plan: every block in ROUND_BLOCKS order, each block's types shuffled
 * WITHIN the block.
 *
 * Shuffling inside a block and not across the whole run is the point: round 1 is
 * always a more/fewer comparison, round 5 is always a "same" round. A child meets
 * one idea at a time, in a stable order, while never seeing the same sequence
 * twice. Every entry also carries its block `key`, so the scene can group rounds.
 */
export function generateRoundPlan() {
  return ROUND_BLOCKS.flatMap((block) =>
    shuffle(block.types).map((type) => ({
      type,
      mode: block.mode,
      block: block.key,
    }))
  );
}

/**
 * One round's data.
 *
 * `prevCategoryKey` keeps two consecutive rounds from using the same item set, so
 * the picnic visibly changes; it is dropped when there is only one set to pick
 * from, which would otherwise loop forever.
 */
export function generateRound(index, prevCategoryKey, type) {
  const pool =
    CATEGORIES.length > 1 ? CATEGORIES.filter((c) => c.key !== prevCategoryKey) : CATEGORIES;
  const category = pool[Math.floor(Math.random() * pool.length)];
  const { maxCount, minDiff, maxDiff } = difficultyForRound(index);

  if (type === 'same') {
    // TEDDY'S BASKET: REFERENCE_MIN..REFERENCE_MAX, never below 3. Matching a
    // pile of one or two is a guess; three and up is a real count.
    const target = randInt(REFERENCE_MIN, REFERENCE_MAX);

    // The decoy must differ, and must stay inside the DRAWABLE range. The old
    // clamp was `maxCount + maxDiff`, which could ask for 12 items — a count with
    // no drawer, so the renderer sized it for a 3-row grid and drew it in 4.
    const diff = randInt(minDiff, maxDiff);
    const options = [];
    for (let d = diff; d >= 1; d -= 1) {
      if (target + d <= MAX_COUNT) options.push(target + d);
      if (target - d >= MIN_COUNT) options.push(target - d);
    }
    // With a 3..10 target inside 1..10 there are always valid decoys, but never
    // trust that silently — fall back to any other in-range count.
    if (options.length === 0) {
      for (let c = MIN_COUNT; c <= MAX_COUNT; c += 1) {
        if (c !== target) options.push(c);
      }
    }
    const decoy = options[Math.floor(Math.random() * options.length)];

    const baskets = shuffle([
      withItems({ id: 'b0', count: target, isMatch: true }),
      withItems({ id: 'b1', count: decoy, isMatch: false }),
    ]);
    const correctId = baskets.find((b) => b.isMatch).id;
    return { index, type, category, target, baskets, correctId };
  }

  if (type === 'three') {
    const subtype = Math.random() < 0.5 ? 'most' : 'fewest';

    // THREE DISTINCT COUNTS inside MIN..MAX.
    //
    // The old version stacked two spacings on a random base and could emit 11.
    // Clamping the result would be wrong here — it would collapse two of the
    // three baskets onto the same count and destroy the "most"/"fewest" question.
    // So the counts are DRAWN from the valid range instead: pick a window whose
    // span is at least the minimum gap, then pick three distinct values in it.
    const gap = Math.max(1, minDiff);
    const span = Math.min(MAX_COUNT, gap * 2 + randInt(0, 1));
    const lo = randInt(MIN_COUNT, Math.max(MIN_COUNT, MAX_COUNT - span));
    const hi = Math.min(MAX_COUNT, lo + span);

    // Candidate values, at least `gap` apart so the comparison is never marginal.
    const pool = [];
    for (let c = lo; c <= hi; c += 1) pool.push(c);
    const picked = [];
    const shuffled = shuffle(pool);
    for (const candidate of shuffled) {
      if (picked.length === 3) break;
      if (picked.every((p) => Math.abs(p - candidate) >= gap)) picked.push(candidate);
    }
    // Guaranteed reachable for every gap the ramp produces (span >= 2*gap means
    // lo, lo+gap, lo+2*gap always exist), but never trust it silently.
    //
    // The fallback SCANS the whole range rather than adding MIN_COUNT + length:
    // that shortcut requested a value that was often already picked and then gave
    // up, leaving TWO baskets — which silently broke the "most"/"fewest" question.
    if (picked.length < 3) {
      for (let c = MIN_COUNT; c <= MAX_COUNT && picked.length < 3; c += 1) {
        if (!picked.includes(c) && picked.every((p) => Math.abs(p - c) >= gap)) {
          picked.push(c);
        }
      }
    }
    // Last resort: distinctness matters more than spacing, because a tie makes the
    // question unanswerable.
    if (picked.length < 3) {
      for (let c = MIN_COUNT; c <= MAX_COUNT && picked.length < 3; c += 1) {
        if (!picked.includes(c)) picked.push(c);
      }
    }

    const counts = shuffle(picked);
    const baskets = counts.map((count, i) => withItems({ id: `b${i}`, count }));
    const targetCount = subtype === 'most' ? Math.max(...counts) : Math.min(...counts);
    const correctId = baskets.find((b) => b.count === targetCount).id;
    return { index, type, subtype, category, baskets, correctId };
  }

  // 'more' or 'fewer': two baskets, never tied.
  //
  // The pair is chosen so BOTH counts are inside MIN..MAX and `diff` apart. The
  // old version floored the base at 2 while `diff` stayed at 5, so round 1 could
  // show 7 items when that round's ceiling was 4 — the early rounds stopped being
  // "obvious at a glance". Drawing the range first fixes that without shrinking
  // the gap the round is meant to teach.
  const diff = randInt(minDiff, maxDiff);
  // Highest base that still leaves room for `diff` on top.
  const highestBase = MAX_COUNT - diff;
  // Lowest base that is at least MIN_COUNT.
  const lowestBase = MIN_COUNT;
  // Keep the pair as low as the round's ceiling implies, but never below the floor.
  const preferredHigh = Math.max(lowestBase, Math.min(highestBase, maxCount - diff));
  const base = randInt(lowestBase, Math.max(lowestBase, preferredHigh));

  const countA = base;
  const countB = base + diff;
  const baskets = shuffle([
    withItems({ id: 'b0', count: countA }),
    withItems({ id: 'b1', count: countB }),
  ]);
  const higherId = baskets.find((b) => b.count === Math.max(countA, countB)).id;
  const lowerId = baskets.find((b) => b.count === Math.min(countA, countB)).id;
  const correctId = type === 'more' ? higherId : lowerId;
  return { index, type, category, baskets, correctId };
}

/** generateRound, stamped with which half (object baskets vs numerals) it is in. */
export function buildRound(index, prevCategoryKey, planEntry) {
  const round = generateRound(index, prevCategoryKey, planEntry.type);
  return { ...round, mode: planEntry.mode };
}

/**
 * The audio KEY for this round's QUESTION, or null when there is no clip.
 *
 * Seven clips cover all twelve rounds because the spoken part is the COMPARISON
 * WORD, not the item or the amounts — those are printed. The mapping is here, in
 * the pure module, so the key can be tested without a Phaser instance and the
 * scene never has to re-derive it.
 *
 * Numerals reuse 'bigger'/'smaller'; object rounds use more/fewer, the "same"
 * round its own line, and the three-basket round splits on `subtype`.
 */
export function promptVoiceKey(round) {
  if (!round) return null;
  if (isNumeralRound(round)) {
    return round.type === 'more' ? 'prompt-bigger' : 'prompt-smaller';
  }
  switch (round.type) {
    case 'more':
      return 'prompt-more';
    case 'fewer':
      return 'prompt-fewer';
    case 'same':
      return 'prompt-same';
    default:
      return round.subtype === 'most' ? 'prompt-most' : 'prompt-fewest';
  }
}

export function isNumeralRound(round) {
  return round.mode === 'numerals';
}

/** The prompt split into three pieces so only the keyword is coloured. */
export function getPromptParts(round) {
  const name = round.category.name;
  if (isNumeralRound(round)) {
    // `after` is EMPTY, not '?'. The scene joins the parts with a space, so a '?'
    // here rendered as "Which number is bigger ?" with a stray gap. The question
    // mark is appended to the keyword instead.
    return round.type === 'more'
      ? { before: 'Which number is', keyword: 'bigger?', after: '' }
      : { before: 'Which number is', keyword: 'smaller?', after: '' };
  }
  switch (round.type) {
    case 'more':
      return { before: 'Which basket has', keyword: 'more', after: `${name}?` };
    case 'fewer':
      return { before: 'Which basket has', keyword: 'fewer', after: `${name}?` };
    case 'same':
      return { before: 'Which basket has the', keyword: 'same number', after: `of ${name} as mine?` };
    default:
      return round.subtype === 'most'
        ? { before: 'Which basket has the', keyword: 'most', after: `${name}?` }
        : { before: 'Which basket has the', keyword: 'fewest', after: `${name}?` };
  }
}

/** The sentence the success card shows, in the original's exact wording. */
export function getResultMessage(round) {
  const name = round.category.name;
  if (isNumeralRound(round)) {
    const counts = round.baskets.map((b) => b.count);
    return round.type === 'more'
      ? `${Math.max(...counts)} is bigger than ${Math.min(...counts)}!`
      : `${Math.min(...counts)} is smaller than ${Math.max(...counts)}!`;
  }
  switch (round.type) {
    case 'more':
      return `You spotted the basket with more ${name}!`;
    case 'fewer':
      return `You spotted the basket with fewer ${name}!`;
    case 'same':
      return `You matched the basket with ${round.target} ${name}!`;
    default:
      return round.subtype === 'most'
        ? `You found the basket with the most ${name}!`
        : `You found the basket with the fewest ${name}!`;
  }
}

/**
 * The ORDERED counts a numeral round is about, for the spoken result line.
 *
 * Returned in the order the sentence reads — "8 is bigger than 5" speaks 8 then
 * 5 — and as numbers only, because this module has no Phaser dependency and
 * cannot know which clips downloaded.
 */
export function resultCounts(round) {
  const counts = round.baskets.map((b) => b.count);
  const hi = Math.max(...counts);
  const lo = Math.min(...counts);
  return round.type === 'more' ? [hi, lo] : [lo, hi];
}

// ---------------------------------------------------------------------------
// ITEM GRID — the shape an emoji pile takes inside one card.
//
// Pure arithmetic rather than a flexbox imitation: the scene needs a CELL SIZE
// to draw the glyphs at, and a deterministic shape means two baskets holding the
// same amount look the same, which is exactly what makes them comparable.
// ---------------------------------------------------------------------------
// A drawer for EVERY count in MIN_COUNT..MAX_COUNT — 1 through 10.
//
// 10 is 5x2 rather than 4x3: a 4-wide row with a half-empty second row reads as
// an awkward leftover, whereas 5x2 is two tidy rows of five and stays countable
// at a glance. It is also the shape a child is most likely to recognise from a
// ten-frame.
const GRID_SHAPES = {
  1: [1, 1],
  2: [2, 1],
  // 3 is 2 + 1, not a single row of three. A row of three across a card looks
  // like a printed line; two-then-one reads as a small handful that has been
  // dropped in, which is the same read the bigger piles give. The leftover item
  // is CENTRED under the pair (itemPositions does that), so it does not look
  // left-justified.
  //
  // CARDS ONLY. Teddy's basket does not read this table — it wraps at
  // REFERENCE.maxColsPerRow — so his basket still shows three in one row.
  3: [2, 2],
  4: [2, 2],
  5: [3, 2],
  6: [3, 2],
  7: [3, 3],
  8: [3, 3],
  9: [3, 3],
  10: [5, 2],
};

// The widest drawer in the table. A pile never needs more columns than this, so it
// is what the glyph-size solver divides the card width by.
export const MAX_GRID_COLS = Math.max(...Object.values(GRID_SHAPES).map(([c]) => c));

/**
 * { cols, rows } for `count` items.
 *
 * CLAMPED TO THE RANGE THAT HAS A DRAWER. This used to clamp to 9 while
 * itemPositions() computed rows from the unclamped count, so a 10-12 item pile
 * was sized for a 3-row grid and then laid out in 4 — the fourth row fell outside
 * the card and the tops were clipped. Both functions now share this clamp, so
 * they cannot disagree.
 */
export function gridDims(count) {
  const n = clamp(Math.round(count), MIN_COUNT, MAX_COUNT);
  const [cols, rows] = GRID_SHAPES[n];
  return { cols, rows };
}

/**
 * Centre points for `count` items inside a `w` x `h` box, in box-local
 * coordinates with (0,0) at the box centre. A short final row is centred rather
 * than left-aligned, so three items never look like two-and-a-gap.
 *
 * `maxCols` overrides the shape's natural column count. The reference basket uses
 * it to spread its items along ONE wide row: a 3x3 block inside a wide, low basket
 * left most of the basket empty, which is what made Teddy's pile hard to read.
 */
export function itemPositions(count, w, h, maxCols = null) {
  // ONE clamp, shared with gridDims, so the row count here can never disagree
  // with the shape the glyph size was computed for.
  const n = clamp(Math.round(count), MIN_COUNT, MAX_COUNT);
  const natural = gridDims(n);

  // `maxCols` forces a specific column count. The reference basket passes its own
  // ITEM COUNT here, which produces a SINGLE ROW — deliberately different from the
  // answer cards' 3- and 5-wide piles, so a child cannot answer by matching the
  // arrangement and has to actually count.
  const cols =
    maxCols && maxCols > 0 ? Math.min(n, Math.floor(maxCols)) : natural.cols;
  const rows = Math.max(1, Math.ceil(n / cols));
  const cellW = w / cols;
  const cellH = h / rows;
  const positions = [];
  for (let i = 0; i < n; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, n - row * cols);
    const rowOffset = ((cols - inRow) * cellW) / 2;
    positions.push({
      x: -w / 2 + rowOffset + cellW * (col + 0.5),
      y: -h / 2 + cellH * (row + 0.5),
    });
  }
  return positions;
}


/**
 * ONE glyph size for a whole round, chosen from the DENSEST basket.
 *
 * Every basket in the round then draws its items at this exact size. That is not
 * cosmetic: if the 2-item basket drew big apples and the 5-item basket drew small
 * ones, a child comparing the two would read the BIGGER GLYPHS as "more" and be
 * taught the wrong thing. Deriving the size from the densest pile also guarantees
 * it fits every basket in the round, which is why it can be as large as the round
 * allows rather than needing per-card shrinking.
 *
 * @param {number[]} counts item count in each basket of the round
 * @param {number} innerW   usable width of one card
 * @param {number} innerH   usable height of one card
 * @param {{min:number,max:number,fillRatio:number}} cfg
 */
export function roundEmojiSize(counts, innerW, innerH, cfg) {
  let smallestCell = Infinity;
  for (const count of counts) {
    if (!count || count <= 0) continue;
    // Per-COUNT cells. A shape is (cols, rows) PAIRED — a 10-pile is 5x2, so its
    // constraint is innerW/5 by innerH/2, NOT the worst of every individual row
    // and column count in the table. Taking them independently reserved a
    // non-existent 5x3 grid and made the card overflow-check fire falsely.
    const { cols, rows } = gridDims(count);
    smallestCell = Math.min(smallestCell, innerW / cols, innerH / rows);
  }
  if (!Number.isFinite(smallestCell)) return cfg.min;
  return Math.max(cfg.min, Math.min(cfg.max, Math.floor(smallestCell * cfg.fillRatio)));
}

/**
 * Positions and glyph size for a pile that WRAPS across `maxCols` columns.
 *
 * Teddy's basket is the one pile that does not use GRID_SHAPES: its arrangement
 * must not mirror the answer cards, or a child could answer by matching the
 * pattern instead of counting. It also wraps at a DIFFERENT width (5 per row),
 * which is why a 7-item reference pile looks nothing like a 7-item card pile.
 *
 * Rows are centred, so a short second row (say 8 items as 5 + 3) sits centred
 * under the full first row rather than left-aligned.
 *
 * @returns {{ positions: Array<{x:number,y:number}>, size: number, rows: number }}
 */
export function wrappedPile(count, w, h, maxCols, cfg) {
  const n = clamp(Math.round(count), MIN_COUNT, MAX_COUNT);
  const cols = Math.max(1, Math.min(n, Math.floor(maxCols)));
  const rows = Math.max(1, Math.ceil(n / cols));

  // The cell is bounded by BOTH axes: a wide row is limited by width, a two-row
  // pile by height. Taking the smaller keeps the glyphs square and non-overlapping.
  const cellW = w / cols;
  const cellH = h / rows;
  const size = Math.max(
    cfg.min,
    Math.min(cfg.max, Math.floor(Math.min(cellW, cellH) * cfg.fillRatio))
  );

  const positions = [];
  for (let i = 0; i < n; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, n - row * cols);
    // Centre each row: a 3-item tail under a 5-item line indents by one cell.
    const rowOffset = ((cols - inRow) * cellW) / 2;
    positions.push({
      x: -w / 2 + rowOffset + cellW * (col + 0.5),
      y: -h / 2 + cellH * (row + 0.5),
    });
  }

  return { positions, size, rows };
}

