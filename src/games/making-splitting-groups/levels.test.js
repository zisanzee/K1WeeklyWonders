import { describe, it, expect } from 'vitest';
import {
  FREE_TOTALS,
  HALF_TOTALS,
  TARGET_PAIRS,
  TOTAL_ROUNDS,
  countAt,
  evaluateSplit,
  feedbackMessage,
  generateRound,
  missionLines,
  missionSpeech,
  modeForRound,
  splitSummary,
  successHeadline,
  totalForRound,
} from '@/games/making-splitting-groups/levels';

// A test RNG so a round is reproducible: it walks a fixed list and wraps. The
// values are chosen to keep the cargo pick in range (0..1).
function seq(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('round plan', () => {
  it('covers exactly the run length in the documented phases', () => {
    const modes = Array.from({ length: TOTAL_ROUNDS }, (_, i) => modeForRound(i));
    expect(modes.slice(0, 3)).toEqual(['free', 'free', 'free']);
    expect(modes.slice(3, 5)).toEqual(['half', 'half']);
    expect(modes.slice(5)).toEqual(['target', 'target', 'target', 'target', 'target']);
  });

  it('keeps every total inside the friendly 1-5 range', () => {
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const mode = modeForRound(i);
      const total = totalForRound(i, mode);
      expect(total).toBeGreaterThanOrEqual(2);
      expect(total).toBeLessThanOrEqual(5);
    }
  });

  it('never produces a half round that cannot be split evenly', () => {
    for (const total of HALF_TOTALS) {
      expect(total % 2).toBe(0);
      expect(total / 2).toBeGreaterThanOrEqual(1);
    }
  });

  it('keeps every target pair inside 1-5 and never asks a rocket for nothing', () => {
    for (const [a, b] of TARGET_PAIRS) {
      expect(a).toBeGreaterThanOrEqual(1);
      expect(b).toBeGreaterThanOrEqual(1);
      expect(a + b).toBeLessThanOrEqual(5);
    }
  });

  it('does not repeat the same target combo', () => {
    const seen = new Set(TARGET_PAIRS.map(([a, b]) => `${a}+${b}`));
    expect(seen.size).toBe(TARGET_PAIRS.length);
  });

  it('every free total can be split into two non-empty groups', () => {
    for (const total of FREE_TOTALS) {
      expect(total).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('generateRound', () => {
  it('deals exactly the round total and starts everything in the bay', () => {
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const round = generateRound(i, null, seq([0.1, 0.5, 0.9]));
      expect(round.items).toHaveLength(round.total);
      expect(countAt(round.items, 'pool')).toBe(round.total);
      expect(countAt(round.items, 'left')).toBe(0);
      expect(countAt(round.items, 'right')).toBe(0);
    }
  });

  it('gives each item a unique id and a numeric tilt', () => {
    const round = generateRound(0, null, seq([0.2, 0.05, 0.95]));
    const ids = new Set(round.items.map((it) => it.id));
    expect(ids.size).toBe(round.items.length);
    for (const it of round.items) {
      expect(typeof it.rotation).toBe('number');
      expect(it.rotation).toBeGreaterThanOrEqual(-10);
      expect(it.rotation).toBeLessThanOrEqual(10);
    }
  });

  it('sets both targets on a half round and neither on a free round', () => {
    const free = generateRound(0, null, seq([0.1]));
    expect(free.targetA).toBeNull();
    expect(free.targetB).toBeNull();

    const half = generateRound(3, null, seq([0.1]));
    expect(half.targetA).toBe(half.targetB);
    expect(half.targetA).toBe(half.total / 2);
  });

  it('uses the round pair as the targets on a target round', () => {
    TARGET_PAIRS.forEach(([a, b], i) => {
      const round = generateRound(5 + i, null, seq([0.3]));
      expect(round.targetA).toBe(a);
      expect(round.targetB).toBe(b);
      expect(round.total).toBe(a + b);
    });
  });

  it('avoids repeating the previous cargo when it can', () => {
    for (const prev of ['alien', 'star', 'moonrock', 'comet', 'ufo', 'planet']) {
      const round = generateRound(0, prev, seq([0.4]));
      expect(round.cargo.key).not.toBe(prev);
    }
  });
});

describe('evaluateSplit', () => {
  it('reports leftover cargo before anything else', () => {
    expect(
      evaluateSplit({ mode: 'free', leftCount: 0, rightCount: 0, poolCount: 3 })
    ).toEqual({ type: 'incomplete', poolCount: 3 });
  });

  it('free mode needs both rockets loaded', () => {
    expect(evaluateSplit({ mode: 'free', leftCount: 3, rightCount: 0, poolCount: 0 })).toEqual({
      type: 'empty-side',
    });
    expect(evaluateSplit({ mode: 'free', leftCount: 0, rightCount: 3, poolCount: 0 })).toEqual({
      type: 'empty-side',
    });
    expect(evaluateSplit({ mode: 'free', leftCount: 1, rightCount: 2, poolCount: 0 })).toEqual({
      type: 'success',
    });
  });

  it('half mode needs a match', () => {
    expect(evaluateSplit({ mode: 'half', leftCount: 1, rightCount: 2, poolCount: 0 })).toEqual({
      type: 'uneven',
    });
    expect(evaluateSplit({ mode: 'half', leftCount: 2, rightCount: 2, poolCount: 0 })).toEqual({
      type: 'success',
    });
  });

  it('target mode needs each rocket exactly', () => {
    const target = { mode: 'target', targetA: 1, targetB: 3, poolCount: 0 };
    expect(evaluateSplit({ ...target, leftCount: 3, rightCount: 1 })).toEqual({ type: 'mismatch' });
    expect(evaluateSplit({ ...target, leftCount: 2, rightCount: 2 })).toEqual({ type: 'mismatch' });
    expect(evaluateSplit({ ...target, leftCount: 1, rightCount: 3 })).toEqual({ type: 'success' });
  });
});

describe('copy', () => {
  it('describes every phase in the round it is given', () => {
    const free = generateRound(0, null, seq([0.1]));
    expect(missionSpeech(free)).toContain('any way you like');

    const half = generateRound(3, null, seq([0.1]));
    expect(missionSpeech(half)).toContain('evenly');

    const target = generateRound(5, null, seq([0.1]));
    expect(missionSpeech(target)).toContain('Red');
  });

  it('splits the mission caption into colour-coded segments on a target round', () => {
    const round = generateRound(5, null, seq([0.1])); // [1, 1]
    const lines = missionLines(round);
    const segments = lines.flat();
    expect(segments.some((s) => s.team === 'red')).toBe(true);
    expect(segments.some((s) => s.team === 'blue')).toBe(true);
  });

  it('names the leftover count in the incomplete toast', () => {
    const round = generateRound(0, null, seq([0.1]));
    expect(feedbackMessage(round, { type: 'incomplete', poolCount: 2 })).toContain('2 more cargo');
  });

  it('offers the exact pair on a mismatch toast', () => {
    const round = generateRound(6, null, seq([0.1])); // [1, 2]
    expect(feedbackMessage(round, { type: 'mismatch' })).toBe('Try Red 1 and Blue 2!');
  });

  it('states the split back on the success card', () => {
    const round = generateRound(0, null, seq([0.1]));
    expect(splitSummary(round, 2, 1)).toMatch(/can be split into 2 and 1/);
    expect(successHeadline(3)).toBe('On a streak!');
    expect(successHeadline(1)).toBe('Blast off!');
  });
});
