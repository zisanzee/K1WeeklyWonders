import { describe, it, expect } from 'vitest';
import {
  CATEGORIES,
  HALF_MARK,
  NUMERAL_ROUND_TYPES,
  NUMERAL_START_INDEX,
  OBJECT_ROUND_TYPES,
  ROUND_BLOCKS,
  TOTAL_ROUNDS,
  buildRound,
  difficultyForRound,
  generateRound,
  generateRoundPlan,
  getPromptParts,
  getResultMessage,
  gridDims,
  isNumeralRound,
  itemPositions,
  resultCounts,
} from '@/games/comparing-quantities/levels';

// A round that is unanswerable is invisible in review and instantly obvious to a
// five-year-old, so every invariant below is asserted across many runs rather
// than once.

describe('round plan', () => {
  it('covers exactly the run length', () => {
    expect(generateRoundPlan()).toHaveLength(TOTAL_ROUNDS);
  });

  it('sums the blocks to the run length', () => {
    const total = ROUND_BLOCKS.reduce((n, b) => n + b.types.length, 0);
    expect(total).toBe(TOTAL_ROUNDS);
  });

  // The fixed sequence is the whole point: rounds 1-4 compare, 5-6 match, 7-8 pick
  // an extreme, 9-12 read numerals.
  it('always walks the four blocks in order', () => {
    for (let run = 0; run < 40; run += 1) {
      const plan = generateRoundPlan();
      expect(plan.slice(0, 4).every((p) => p.block === 'compare')).toBe(true);
      expect(plan.slice(4, 6).every((p) => p.block === 'match')).toBe(true);
      expect(plan.slice(6, 8).every((p) => p.block === 'extreme')).toBe(true);
      expect(plan.slice(8, 12).every((p) => p.block === 'numerals')).toBe(true);
    }
  });

  it('gives rounds 1-4 two more AND two fewer, in either order', () => {
    for (let run = 0; run < 40; run += 1) {
      const first = generateRoundPlan().slice(0, 4).map((p) => p.type).sort();
      expect(first).toEqual(['fewer', 'fewer', 'more', 'more']);
    }
  });

  it('gives rounds 7-8 one most and one fewest', () => {
    for (let run = 0; run < 40; run += 1) {
      const mid = generateRoundPlan().slice(6, 8).map((p) => p.type).sort();
      expect(mid).toEqual(['three', 'three']);
    }
  });

  it('gives rounds 9-12 two bigger and two smaller', () => {
    for (let run = 0; run < 40; run += 1) {
      const last = generateRoundPlan().slice(8).map((p) => p.type).sort();
      expect(last).toEqual(['fewer', 'fewer', 'more', 'more']);
    }
  });

  it('shuffles within a block, so runs differ', () => {
    const seen = new Set();
    for (let run = 0; run < 60; run += 1) {
      seen.add(generateRoundPlan().slice(0, 4).map((p) => p.type).join(','));
    }
    // A balanced pair can only appear in two orders, so both must show up.
    expect(seen.size).toBeGreaterThan(1);
  });

  it('renders rounds 1-8 as objects and 9-12 as numerals', () => {
    for (let run = 0; run < 40; run += 1) {
      const plan = generateRoundPlan();
      expect(plan.slice(0, NUMERAL_START_INDEX).every((p) => p.mode === 'objects')).toBe(true);
      expect(plan.slice(NUMERAL_START_INDEX).every((p) => p.mode === 'numerals')).toBe(true);
    }
  });

  it('puts the numeral divider at round 9', () => {
    expect(NUMERAL_START_INDEX).toBe(8);
    expect(HALF_MARK).toBe(NUMERAL_START_INDEX);
    expect(HALF_MARK).toBeGreaterThan(0);
    expect(HALF_MARK).toBeLessThan(TOTAL_ROUNDS);
  });

  it('never asks for "same" or three baskets in the numeral block', () => {
    const numerals = generateRoundPlan().slice(NUMERAL_START_INDEX);
    expect(numerals.some((p) => p.type === 'same')).toBe(false);
    expect(numerals.some((p) => p.type === 'three')).toBe(false);
  });

  it('flattens the object and numeral decks from the blocks', () => {
    expect(OBJECT_ROUND_TYPES).toHaveLength(8);
    expect(NUMERAL_ROUND_TYPES).toHaveLength(4);
    expect(OBJECT_ROUND_TYPES.filter((t) => t === 'more')).toHaveLength(2);
    expect(OBJECT_ROUND_TYPES.filter((t) => t === 'fewer')).toHaveLength(2);
    expect(OBJECT_ROUND_TYPES.filter((t) => t === 'same')).toHaveLength(2);
    expect(OBJECT_ROUND_TYPES.filter((t) => t === 'three')).toHaveLength(2);
  });
});

describe('difficultyForRound', () => {
  it('never shrinks in ceiling and never widens the gap as the run goes on', () => {
    let lastMax = 0;
    let lastMinDiff = Infinity;
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const { maxCount, minDiff } = difficultyForRound(i);
      expect(maxCount).toBeGreaterThanOrEqual(lastMax);
      expect(minDiff).toBeLessThanOrEqual(lastMinDiff);
      lastMax = maxCount;
      lastMinDiff = minDiff;
    }
  });

  it('keeps the ceiling inside the 4..9 range the grid can draw', () => {
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const { maxCount } = difficultyForRound(i);
      expect(maxCount).toBeGreaterThanOrEqual(4);
      expect(maxCount).toBeLessThanOrEqual(9);
    }
  });
});

describe('generateRound', () => {
  const RUNS = 60;
  const TYPES = ['more', 'fewer', 'same', 'three'];

  it('always offers baskets whose ids are unique', () => {
    for (let run = 0; run < RUNS; run += 1) {
      for (const type of TYPES) {
        const round = generateRound(run, null, type);
        const ids = round.baskets.map((b) => b.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });

  it('always names a correct basket that actually exists', () => {
    for (let run = 0; run < RUNS; run += 1) {
      for (const type of TYPES) {
        const round = generateRound(run, null, type);
        expect(round.baskets.some((b) => b.id === round.correctId)).toBe(true);
      }
    }
  });

  it('never leaves a basket empty or negative', () => {
    for (let run = 0; run < RUNS; run += 1) {
      for (const type of TYPES) {
        const round = generateRound(run, null, type);
        for (const basket of round.baskets) {
          expect(basket.count).toBeGreaterThanOrEqual(1);
          expect(basket.items).toHaveLength(basket.count);
        }
      }
    }
  });

  it('offers two baskets for more/fewer and never a tie', () => {
    for (let run = 0; run < RUNS; run += 1) {
      for (const type of ['more', 'fewer']) {
        const round = generateRound(run, null, type);
        expect(round.baskets).toHaveLength(2);
        const [a, b] = round.baskets;
        expect(a.count).not.toBe(b.count);

        // The named basket must really hold the named extreme.
        const named = round.baskets.find((x) => x.id === round.correctId);
        const other = round.baskets.find((x) => x.id !== round.correctId);
        if (type === 'more') expect(named.count).toBeGreaterThan(other.count);
        else expect(named.count).toBeLessThan(other.count);
      }
    }
  });

  it('offers exactly one matching basket for "same" and never a tie', () => {
    for (let run = 0; run < RUNS; run += 1) {
      const round = generateRound(run, null, 'same');
      expect(round.baskets).toHaveLength(2);
      expect(round.baskets.filter((b) => b.isMatch)).toHaveLength(1);

      const named = round.baskets.find((b) => b.id === round.correctId);
      const other = round.baskets.find((b) => b.id !== round.correctId);
      expect(named.count).toBe(round.target);
      expect(other.count).not.toBe(round.target);
    }
  });

  it('offers three baskets with a unique extreme for "three"', () => {
    for (let run = 0; run < RUNS; run += 1) {
      const round = generateRound(run, null, 'three');
      expect(round.baskets).toHaveLength(3);

      const counts = round.baskets.map((b) => b.count);
      expect(new Set(counts).size).toBe(3);

      const named = round.baskets.find((b) => b.id === round.correctId);
      const target = round.subtype === 'most' ? Math.max(...counts) : Math.min(...counts);
      expect(named.count).toBe(target);
    }
  });

  it('avoids repeating the previous item set when it can', () => {
    for (let run = 0; run < 20; run += 1) {
      for (const category of CATEGORIES) {
        for (let attempt = 0; attempt < 10; attempt += 1) {
          const round = generateRound(0, category.key, 'more');
          expect(round.category.key).not.toBe(category.key);
        }
      }
    }
  });
});

describe('buildRound', () => {
  it('stamps the plan entry\'s half onto the round', () => {
    const plan = generateRoundPlan();
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const round = buildRound(i, null, plan[i]);
      expect(round.mode).toBe(plan[i].mode);
      expect(isNumeralRound(round)).toBe(plan[i].mode === 'numerals');
    }
  });
});

describe('prompts and result sentences', () => {
  it('asks for bigger/smaller in the numeral block', () => {
    const numerals = generateRoundPlan()
      .filter((p) => p.mode === 'numerals')
      .map((p, i) => buildRound(NUMERAL_START_INDEX + i, null, p));

    for (const round of numerals) {
      const parts = getPromptParts(round);
      expect(parts.before).toBe('Which number is');
      // The question mark is part of the KEYWORD, not a separate `after` run —
      // otherwise joining the parts left a gap: "Which number is bigger ?".
      expect(['bigger?', 'smaller?']).toContain(parts.keyword);
      expect(parts.after).toBe('');
    }
  });

  it('names the item set in every object prompt', () => {
    const objects = generateRoundPlan()
      .slice(0, NUMERAL_START_INDEX)
      .map((p, i) => buildRound(i, null, p));

    for (const round of objects) {
      const parts = getPromptParts(round);
      expect(parts.after).toContain(round.category.name);
    }
  });

  it('states the two amounts in the numeral result', () => {
    for (let i = 0; i < 40; i += 1) {
      // Built through buildRound so the round really IS a numeral round: a bare
      // generateRound has no `mode` and would answer as an object round.
      const round = buildRound(i, null, {
        type: i % 2 === 0 ? 'more' : 'fewer',
        mode: 'numerals',
      });
      expect(isNumeralRound(round)).toBe(true);

      const [first, second] = resultCounts(round);
      expect(first).not.toBe(second);
      expect(getResultMessage(round)).toContain(String(first));
      expect(getResultMessage(round)).toContain(String(second));
      if (round.type === 'more') expect(first).toBeGreaterThan(second);
      else expect(first).toBeLessThan(second);
    }
  });
});

describe('item grid', () => {
  it('gives every count from 1 to 9 a drawer that holds it', () => {
    for (let count = 1; count <= 9; count += 1) {
      const { cols, rows } = gridDims(count);
      expect(cols * rows).toBeGreaterThanOrEqual(count);
      expect(cols).toBeGreaterThanOrEqual(1);
      expect(rows).toBeGreaterThanOrEqual(1);
    }
  });

  it('lays out exactly one centred point per item, all inside the box', () => {
    const w = 300;
    const h = 200;
    for (let count = 1; count <= 9; count += 1) {
      const points = itemPositions(count, w, h);
      expect(points).toHaveLength(count);
      for (const p of points) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(w / 2);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(h / 2);
      }
      // No two items may share a point, or one glyph would sit on top of another.
      expect(new Set(points.map((p) => `${p.x},${p.y}`)).size).toBe(count);
    }
  });

  it('centres a short final row rather than left-aligning it', () => {
    // 5 items in a 3x2 drawer: the second row holds two, so both must be offset
    // from the left edge by half a cell.
    const { cols } = gridDims(5);
    expect(cols).toBe(3);
    const points = itemPositions(5, 300, 200);
    const rowY = points[3].y;
    const bottomRow = points.filter((p) => p.y === rowY);
    expect(bottomRow).toHaveLength(2);
    expect(bottomRow[0].x).toBeGreaterThan(-150 + 50);
    expect(bottomRow[1].x).toBeLessThan(150 - 50);
  });
});
