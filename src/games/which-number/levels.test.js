import { describe, it, expect } from 'vitest';
import {
  BLOCK_SIZE,
  MAX_NUM,
  MIN_NUM,
  NUMBER_WORDS,
  TOTAL_ROUNDS,
  WINDOW_SIZE,
  buildPlan,
  generateOptions,
  generateRound,
  getBlockIndex,
  getPromptParts,
  getResultMessage,
  getSpeechPrompt,
  getWindowStart,
} from '@/games/which-number/levels';

// These are the parts of the game that are invisible until a child plays: an
// answer set that accidentally omits the correct value, or a slider window that
// hides the number the child is on, reads as the game being broken. Pinned
// exhaustively across the whole 1..10 space rather than sampled.
describe('round plan', () => {
  it('covers exactly the run length', () => {
    expect(buildPlan()).toHaveLength(TOTAL_ROUNDS);
  });

  it('only ever asks before or after', () => {
    for (const type of buildPlan()) {
      expect(['before', 'after']).toContain(type);
    }
  });

  it('balances each five-round block with at least two of each type', () => {
    // A block that asked "before" five times would turn a difficulty ramp into
    // a repetition test.
    for (let block = 0; block < TOTAL_ROUNDS / BLOCK_SIZE; block += 1) {
      const slice = buildPlan().slice(block * BLOCK_SIZE, (block + 1) * BLOCK_SIZE);
      const befores = slice.filter((t) => t === 'before').length;
      expect(befores).toBeGreaterThanOrEqual(2);
      expect(befores).toBeLessThanOrEqual(3);
    }
  });

  it('groups rounds into three blocks of five', () => {
    expect(getBlockIndex(0)).toBe(0);
    expect(getBlockIndex(4)).toBe(0);
    expect(getBlockIndex(5)).toBe(1);
    expect(getBlockIndex(14)).toBe(2);
  });
});

describe('generateRound', () => {
  it('never produces an answer outside 1..10', () => {
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      const type = i % 2 === 0 ? 'before' : 'after';
      const round = generateRound(i, type, null);
      expect(round.correct).toBeGreaterThanOrEqual(MIN_NUM);
      expect(round.correct).toBeLessThanOrEqual(MAX_NUM);
      expect(round.reference).toBeGreaterThanOrEqual(MIN_NUM);
      expect(round.reference).toBeLessThanOrEqual(MAX_NUM);
    }
  });

  it('is always exactly one step away from the reference', () => {
    for (let i = 0; i < 200; i += 1) {
      const type = i % 2 === 0 ? 'before' : 'after';
      const round = generateRound(i, type, null);
      expect(round.correct).toBe(type === 'before' ? round.reference - 1 : round.reference + 1);
    }
  });

  it('spells the prompt as a numeral only in the first block', () => {
    expect(generateRound(0, 'before', null).promptNumeral).toBe(true);
    expect(generateRound(4, 'after', null).promptNumeral).toBe(true);
    expect(generateRound(5, 'before', null).promptNumeral).toBe(false);
    expect(generateRound(14, 'after', null).promptNumeral).toBe(false);
  });

  it('avoids repeating the previous reference when it can', () => {
    // Not a hard guarantee (the 8-attempt guard exists for the tiny range), so
    // this samples: a reference that follows itself on most draws would mean the
    // guard never reaches the retry branch at all.
    let repeats = 0;
    for (let i = 0; i < 100; i += 1) {
      const round = generateRound(0, 'before', 7);
      if (round.reference === 7) repeats += 1;
    }
    expect(repeats).toBeLessThan(60);
  });
});

describe('answer options', () => {
  it('always offers exactly three choices including the correct one', () => {
    for (let reference = MIN_NUM; reference <= MAX_NUM; reference += 1) {
      for (const type of ['before', 'after']) {
        const correct = type === 'before' ? reference - 1 : reference + 1;
        if (correct < MIN_NUM || correct > MAX_NUM) continue;

        const options = generateOptions(reference, type, correct);
        expect(options).toHaveLength(3);
        expect(options.some((o) => o.value === correct)).toBe(true);
      }
    }
  });

  it('never repeats a value within one round', () => {
    for (let i = 0; i < 300; i += 1) {
      const round = generateRound(i, i % 2 === 0 ? 'before' : 'after', null);
      const values = round.options.map((o) => o.value);
      expect(new Set(values).size).toBe(3);
    }
  });

  it('includes the wrong-direction trap when it is in range', () => {
    // reference 5, "before" → correct 4, trap 6 (the after answer).
    const options = generateOptions(5, 'before', 4);
    expect(options.map((o) => o.value)).toContain(6);
  });

  it('includes the reference itself as a trap when it is not the answer', () => {
    const options = generateOptions(5, 'before', 4);
    expect(options.map((o) => o.value)).toContain(5);
  });

  it('spells every option', () => {
    const options = generateOptions(5, 'after', 6);
    for (const option of options) {
      expect(option.word).toBe(NUMBER_WORDS[option.value]);
    }
  });

  it('stays inside 1..10 for edge references', () => {
    for (const [reference, type] of [
      [10, 'before'],
      [1, 'after'],
      [2, 'after'],
      [9, 'before'],
    ]) {
      const correct = type === 'before' ? reference - 1 : reference + 1;
      for (const option of generateOptions(reference, type, correct)) {
        expect(option.value).toBeGreaterThanOrEqual(MIN_NUM);
        expect(option.value).toBeLessThanOrEqual(MAX_NUM);
      }
    }
  });
});

describe('slider window', () => {
  it('keeps the highlighted number inside the five-wide window', () => {
    for (let n = MIN_NUM; n <= MAX_NUM; n += 1) {
      const start = getWindowStart(n);
      expect(start).toBeGreaterThanOrEqual(MIN_NUM);
      expect(n).toBeGreaterThanOrEqual(start);
      expect(n).toBeLessThanOrEqual(start + WINDOW_SIZE - 1);
    }
  });

  it('never runs the window off either end of the range', () => {
    for (let n = MIN_NUM; n <= MAX_NUM; n += 1) {
      const start = getWindowStart(n);
      expect(start + WINDOW_SIZE - 1).toBeLessThanOrEqual(MAX_NUM);
    }
  });

  it('pins to the ends rather than scrolling past them', () => {
    expect(getWindowStart(1)).toBe(1);
    expect(getWindowStart(2)).toBe(1);
    expect(getWindowStart(10)).toBe(MAX_NUM - WINDOW_SIZE + 1);
    expect(getWindowStart(9)).toBe(MAX_NUM - WINDOW_SIZE + 1);
  });
});

describe('wording', () => {
  it('shows the numeral in the first block and the word afterwards', () => {
    const numeralRound = { type: 'before', reference: 7, promptNumeral: true };
    const wordRound = { type: 'before', reference: 7, promptNumeral: false };

    expect(getPromptParts(numeralRound).after).toBe('7?');
    expect(getPromptParts(wordRound).after).toBe('seven?');
  });

  it('names the direction in the keyword slot', () => {
    expect(getPromptParts({ type: 'before', reference: 3, promptNumeral: false }).keyword).toBe('before');
    expect(getPromptParts({ type: 'after', reference: 3, promptNumeral: false }).keyword).toBe('after');
  });

  it('speaks a full sentence, whatever the block', () => {
    // The numera/word split is a DISPLAY choice; the voice line is always words.
    expect(getSpeechPrompt({ type: 'before', reference: 7, promptNumeral: true })).toBe(
      'What number comes right before seven?'
    );
  });

  it('states the relationship in the result sentence', () => {
    expect(getResultMessage({ type: 'before', reference: 7, correct: 6 })).toBe(
      'six comes right before seven!'
    );
    expect(getResultMessage({ type: 'after', reference: 7, correct: 8 })).toBe(
      'eight comes right after seven!'
    );
  });
});
