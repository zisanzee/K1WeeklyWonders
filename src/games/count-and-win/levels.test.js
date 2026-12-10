import { describe, it, expect } from 'vitest';
import {
  BASKET,
  CATEGORIES,
  NUMBER_WORDS,
  ORCHARD,
  TOTAL_ROUNDS,
  completionTitle,
  countAt,
  farmerPrompt,
  farmerPromptParts,
  feedbackFor,
  promptClips,
  generateRound,
  generateRoundPlan,
  moveItem,
  starsTemplate,
  successEmoji,
  successHeadline,
  successLine,
  targetLabel,
} from '@/games/count-and-win/levels';
import { PROMPT_AUDIO } from '@/games/count-and-win/assets';
import { ITEM, PANEL } from '@/games/count-and-win/tuning';

// These are the parts of the game that are invisible until a child plays: an
// orchard that is already empty on arrival, a round whose Check can never be
// satisfied, a basket that loses items on a move, or a prompt that does not read
// as English. Pinned here rather than found on a tablet.

describe('round plan', () => {
  it('covers exactly the run length', () => {
    expect(generateRoundPlan()).toHaveLength(TOTAL_ROUNDS);
  });

  it('asks for every target 1..10 exactly once', () => {
    const targets = generateRoundPlan().map((p) => p.target);
    expect(new Set(targets).size).toBe(TOTAL_ROUNDS);
    expect(Math.min(...targets)).toBe(1);
    expect(Math.max(...targets)).toBe(10);
  });

  it('splits the display format evenly between numeral and word', () => {
    const formats = generateRoundPlan().map((p) => p.format);
    expect(formats.filter((f) => f === 'numeral')).toHaveLength(TOTAL_ROUNDS / 2);
    expect(formats.filter((f) => f === 'word')).toHaveLength(TOTAL_ROUNDS / 2);
  });
});

describe('harvest sets', () => {
  it('contains only fruit and vegetables', () => {
    // Animals and toys used to be here, which made the game read as three
    // unrelated games — counting puppies is not a harvest.
    expect(CATEGORIES.map((c) => c.key).sort()).toEqual(['fruit', 'vegetable']);
  });

  it('gives every item an emoji, a plural name and a singular one', () => {
    CATEGORIES.forEach((category) => {
      expect(category.items.length).toBeGreaterThanOrEqual(8);
      category.items.forEach((item) => {
        expect(item.emoji.length).toBeGreaterThan(0);
        expect(item.name.length).toBeGreaterThan(2);
        // Both forms are used mid-sentence, so both are lower-case.
        expect(item.name).toBe(item.name.toLowerCase());
        expect(item.one).toBe(item.one.toLowerCase());
        expect(item.one.length).toBeGreaterThan(1);
      });
    });
  });

  it('never prints a plural after a single count', () => {
    // Round 1 always asks for exactly one item, so this is the FIRST prompt a
    // child sees: "Farmer Finn needs one strawberries" shipped once and is simply
    // wrong English. Every item is checked, not a sample.
    CATEGORIES.forEach((category) => {
      category.items.forEach((item) => {
        const round = { target: 1, format: 'numeral', item };
        expect(farmerPrompt(round)).toBe(`Farmer Finn needs 1 ${item.one}`);
        expect(successLine(round)).toContain(`1 ${item.one} `);
        // The plural must not survive at count 1.
        if (item.name !== item.one) {
          expect(farmerPrompt(round)).not.toContain(item.name);
        }
      });
    });
  });

  it('uses the plural for every count above one', () => {
    CATEGORIES.forEach((category) => {
      category.items.forEach((item) => {
        for (let target = 2; target <= 10; target += 1) {
          const round = { target, format: 'numeral', item };
          expect(farmerPrompt(round)).toBe(`Farmer Finn needs ${target} ${item.name}`);
        }
      });
    });
  });

  it('never repeats the same item inside one set', () => {
    CATEGORIES.forEach((category) => {
      const names = category.items.map((i) => i.name);
      expect(new Set(names).size).toBe(names.length);
      const emoji = category.items.map((i) => i.emoji);
      expect(new Set(emoji).size).toBe(emoji.length);
    });
  });

  it('uses the CORRECT emoji for every item', () => {
    // These are pinned by CODE POINT, because a wrong surrogate pair is invisible
    // in review: four were wrong before this test existed (cucumber held a leafy
    // green, garlic an onion, lemons a pineapple, peas a bell pepper).
    const expected = {
      apples: 0x1f34e,
      bananas: 0x1f34c,
      oranges: 0x1f34a,
      strawberries: 0x1f353,
      peaches: 0x1f351,
      lemons: 0x1f34b,
      carrots: 0x1f955,
      tomatoes: 0x1f345,
      cucumbers: 0x1f952,
      eggplants: 0x1f346,
      potatoes: 0x1f954,
    };

    const actual = {};
    CATEGORIES.forEach((category) =>
      category.items.forEach((item) => {
        actual[item.name] = item.emoji.codePointAt(0);
      })
    );

    expect(actual).toEqual(expected);
  });

  it('avoids emoji newer than 13.0, which render as empty boxes on old tablets', () => {
    // A tofu box is a worse failure for a child than a different vegetable. The set
    // no longer contains anything newer than Emoji 3.0, so there is no allowance
    // list any more — everything must sit below the 13.0 additions.
    const EMOJI_12 = new Set(); // nothing in use needs an allowance
    const EMOJI_13_PLUS_START = 0x1fad0; // bell pepper onward (13.0+)

    CATEGORIES.forEach((category) =>
      category.items.forEach((item) => {
        const cp = item.emoji.codePointAt(0);
        const isKnownNew = EMOJI_12.has(cp);
        expect(cp < EMOJI_13_PLUS_START || isKnownNew).toBe(true);
      })
    );
  });
});

describe('generateRound', () => {
  it('scatters strictly more items than the target, so the child must count', () => {
    for (let target = 1; target <= 10; target += 1) {
      for (let i = 0; i < 40; i += 1) {
        const round = generateRound(0, null, target, 'numeral');
        expect(round.items.length).toBeGreaterThan(target);
        expect(round.items.length).toBeLessThanOrEqual(target + 4);
        expect(round.items.length).toBeGreaterThanOrEqual(target + 2);
      }
    }
  });

  it('starts every item in the orchard, so the basket is empty on arrival', () => {
    const round = generateRound(0, null, 5, 'numeral');
    expect(countAt(round.items, ORCHARD)).toBe(round.items.length);
    expect(countAt(round.items, BASKET)).toBe(0);
  });

  it('never repeats the previous round’s set when it can avoid it', () => {
    let repeats = 0;
    for (let i = 0; i < 200; i += 1) {
      if (generateRound(1, CATEGORIES[0].key, 4, 'numeral').category.key === CATEGORIES[0].key) {
        repeats += 1;
      }
    }
    expect(repeats).toBe(0);
  });

  it('carries the target and format through to the round', () => {
    const round = generateRound(3, null, 7, 'word');
    expect(round.target).toBe(7);
    expect(round.format).toBe('word');
  });

  it('gives every item a unique id within the round', () => {
    for (let target = 1; target <= 10; target += 1) {
      const ids = generateRound(2, null, target, 'numeral').items.map((it) => it.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('keeps each tilt inside the range that protects the drag targets', () => {
    // The tilt is capped at 6 degrees because the hit rect is the whole card and
    // the tiles sit on a 92px pitch: 82 * (cos6 + sin6) = 90.1, still inside the
    // pitch. Above ~7.5 degrees neighbouring drag targets would overlap.
    generateRound(0, null, 8, 'numeral').items.forEach((it) => {
      expect(it.rotation).toBeGreaterThanOrEqual(-6);
      expect(it.rotation).toBeLessThanOrEqual(6);
    });
  });
});

describe('prompt audio chain', () => {
  it('speaks phrase, number, item — in that order', () => {
    const round = {
      target: 4,
      format: 'numeral',
      item: { itemKey: 'carrots', name: 'carrots', one: 'carrot' },
    };
    expect(promptClips(round)).toEqual([
      'prompt-farmer-finn-needs',
      'voice-four',
      'prompt-carrots',
    ]);
  });

  it('drops a piece rather than emitting a null when something is missing', () => {
    // A round whose item has no recorded clip must still say "Farmer Finn needs
    // four" instead of queueing a `prompt-undefined` that never plays and stalls
    // the sentence on the first gap.
    const round = { target: 2, format: 'numeral', item: { name: 'x', one: 'x' } };
    expect(promptClips(round)).toEqual(['prompt-farmer-finn-needs', 'voice-two']);
  });

  it('has a recorded clip for EVERY item in the game', () => {
    // The join between levels.js (`itemKey`) and assets.js (`prompt-<key>`) is by
    // string only, so a renamed key would silently unvoice that round. This is the
    // test that catches it.
    CATEGORIES.forEach((category) => {
      category.items.forEach((item) => {
        expect(item.itemKey, `${item.name} needs an itemKey`).toBeTruthy();
        expect(PROMPT_AUDIO, `${item.name} has no prompt clip`).toHaveProperty(
          `prompt-${item.itemKey}`
        );
      });
    });
  });

  it('has the phrase clip, without which no prompt can be spoken', () => {
    expect(PROMPT_AUDIO).toHaveProperty('prompt-farmer-finn-needs');
  });

  it('uses a unique itemKey per item', () => {
    const keys = CATEGORIES.flatMap((c) => c.items.map((i) => i.itemKey));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('moveItem', () => {
  it('moves one item and leaves the rest alone', () => {
    const round = generateRound(0, null, 3, 'numeral');
    const first = round.items[0];
    const next = moveItem(round.items, first.id, BASKET);

    expect(countAt(next, BASKET)).toBe(1);
    expect(countAt(next, ORCHARD)).toBe(round.items.length - 1);
    expect(next.find((it) => it.id === first.id).location).toBe(BASKET);
  });

  it('never mutates the array it is given', () => {
    const round = generateRound(0, null, 3, 'numeral');
    const before = round.items.map((it) => it.location);
    moveItem(round.items, round.items[0].id, BASKET);
    expect(round.items.map((it) => it.location)).toEqual(before);
  });

  it('is a no-op for an item already in the destination', () => {
    const round = generateRound(0, null, 3, 'numeral');
    const first = round.items[0];
    const inBasket = moveItem(round.items, first.id, BASKET);
    expect(moveItem(inBasket, first.id, BASKET)).toBe(inBasket);
  });

  it('is a no-op for an unknown id', () => {
    const round = generateRound(0, null, 3, 'numeral');
    expect(moveItem(round.items, 'nope', BASKET)).toBe(round.items);
  });

  it('moves an item back out of the basket too', () => {
    const round = generateRound(0, null, 3, 'numeral');
    const first = round.items[0];
    const inBasket = moveItem(round.items, first.id, BASKET);
    const back = moveItem(inBasket, first.id, ORCHARD);
    expect(countAt(back, BASKET)).toBe(0);
  });
});

describe('feedbackFor', () => {
  it('reports nothing when the count is right', () => {
    expect(feedbackFor(4, 4)).toBeNull();
  });

  it('asks for more when short', () => {
    expect(feedbackFor(2, 5)).toEqual({
      over: false,
      diff: 3,
      message: 'Add 3 more! \u2B50',
    });
  });

  it('asks to take some out when over', () => {
    expect(feedbackFor(7, 4)).toEqual({
      over: true,
      diff: 3,
      message: 'Too many! Take out 3 \uD83E\uDDFA',
    });
  });

  it('covers every count from 0 to 14 against a target of 1..10', () => {
    for (let target = 1; target <= 10; target += 1) {
      for (let count = 0; count <= 14; count += 1) {
        const result = feedbackFor(count, target);
        expect(result === null).toBe(count === target);
        if (result) expect(result.diff).toBe(Math.abs(count - target));
      }
    }
  });
});

describe('prompt', () => {
  it('spells the target in word rounds and shows the numeral otherwise', () => {
    expect(targetLabel({ target: 6, format: 'word' })).toBe(NUMBER_WORDS[6]);
    expect(targetLabel({ target: 6, format: 'numeral' })).toBe('6');
  });

  it('is the ONE sentence in the game, naming the farmer and the item', () => {
    const round = generateRound(0, null, 3, 'numeral');
    expect(farmerPrompt(round)).toBe(`Farmer Finn needs 3 ${round.item.name}`);
  });

  it('reads as a sentence in a word round too', () => {
    const round = {
      target: 2,
      format: 'word',
      item: { name: 'corn', one: 'corn', emoji: '\uD83C\uDF3D' },
    };
    expect(farmerPrompt(round)).toBe('Farmer Finn needs two corn');
  });

  it('splits the amount out so the scene can style it on its own', () => {
    // The scene draws THREE pieces so the amount can be larger and outlined. They
    // must reassemble into exactly the plain sentence, or the styled version and
    // the tested one silently diverge.
    CATEGORIES.forEach((category) => {
      category.items.forEach((item) => {
        for (const target of [1, 5, 10]) {
          for (const format of ['numeral', 'word']) {
            const round = { target, format, item };
            const parts = farmerPromptParts(round);
            expect(`${parts.before} ${parts.value} ${parts.after}`).toBe(
              farmerPrompt(round)
            );
            expect(parts.value).toBe(targetLabel(round));
          }
        }
      });
    });
  });

  it('carries no trailing exclamation or emoji', () => {
    // The number block beside it already shouts the amount; a sentence ending in
    // "!" and an emoji on top of that read as a second instruction.
    const round = generateRound(0, null, 4, 'numeral');
    const prompt = farmerPrompt(round);
    expect(prompt.endsWith('!')).toBe(false);
    expect(prompt).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });
});

describe('panel geometry', () => {
  // These pin the numbers that would otherwise fail silently on a tablet: a row
  // that overflows the panel is clipped by nothing (the panels are drawn, not
  // scrollable), and a stack taller than the panel simply runs out of room.
  it('fits five pieces across the panel width', () => {
    const usable = PANEL.right - PANEL.left - PANEL.itemsInsetX * 2;
    const rowWidth = 5 * ITEM.tileW + 4 * ITEM.gapX;
    expect(rowWidth).toBeLessThanOrEqual(usable);
  });

  it('leaves room for the three rows the largest round needs', () => {
    // The biggest round is target 10 + 4 decoys = 14 pieces, which is 5 + 5 + 4.
    const rows = Math.ceil((10 + 4) / 5);
    const stackH = rows * ITEM.tileH + (rows - 1) * ITEM.gapY;
    const available = PANEL.h - PANEL.itemsInsetTop;
    expect(rows).toBe(3);
    expect(stackH).toBeLessThanOrEqual(available);
  });

  it('fits three rows in the BASKET art, not just in the panel', () => {
    // A child can drag every piece into the basket (and then be told "too many"),
    // so the basket's mouth has to hold the same three rows as the orchard tray —
    // and it is the tighter of the two, because its content area is a slice of a
    // 720x295 painted dish rather than the full panel height.
    const ART_W = 720;
    const ART_H = 295;
    const fitW = PANEL.right - PANEL.left;
    const fitH = (ART_H / ART_W) * fitW;

    const mouthH = fitH * (PANEL.basketContentBottomFrac - PANEL.basketContentTopFrac);
    const stackH = 3 * ITEM.tileH + 2 * ITEM.gapY;

    expect(fitH).toBeLessThanOrEqual(PANEL.h); // the art fits without cropping
    expect(stackH).toBeLessThanOrEqual(mouthH);
  });

  it('keeps the two panels from overlapping', () => {
    expect(PANEL.orchardTop + PANEL.h).toBeLessThan(PANEL.basketTop);
  });
});

describe('labels', () => {
  it('builds the success line with the label and the emoji', () => {
    const round = {
      target: 2,
      format: 'word',
      item: { name: 'corn', one: 'corn', emoji: '\uD83C\uDF3D' },
    };
    expect(successLine(round)).toBe('You counted two corn \uD83C\uDF3D');
  });

  it('escalates the headline and emoji at a three-round streak', () => {
    expect(successHeadline(0)).toBe('Perfect!');
    expect(successHeadline(2)).toBe('Perfect!');
    expect(successHeadline(3)).toBe('On a streak!');
    expect(successEmoji(2)).toBe('\uD83C\uDF89');
    expect(successEmoji(3)).toBe('\uD83C\uDF1F');
  });

  it('names the player on the completion card', () => {
    expect(completionTitle('Ada')).toBe('Amazing counting, Ada!');
    expect(starsTemplate(7, TOTAL_ROUNDS)).toBe('You earned 7 out of 10 stars');
  });
});
