// GameScene.js
// Comparing Quantities (Teddy's Picnic Adventure) — the one and only scene.
//
// Teddy asks which basket holds more / fewer / the same number of picnic things,
// and for the last six rounds he asks which NUMERAL is bigger or smaller. The
// child taps a whole basket card. A wrong tap shakes that card and lets them try
// again (the round is never lost); a right tap reveals the success card, which
// the child dismisses with one tap.
//
// Everything visual is drawn from ./tuning.js — there is no inline magic number
// below. Top to bottom on the shared 720x1080 portrait canvas:
//
//   HUD        progress dots · title · round line · mute (right)
//   Teddy      the bear asking the question, with a bob
//   bubble     the question, in mixed colours
//   reference  "Teddy's basket" — only on a "same" round
//   cards      two or three tap-anywhere basket cards
//   hint       one free nudge per round
//
// NO DRAGGING anywhere: every control is a plain tap, and each card's hit area
// is its WHOLE face, so nothing needs accuracy.
//
// SCORING AND THE WRONG COUNT follow the shared house system exactly (see
// which-number / count-and-win): a star per completed round, `mistakes` counts
// every wrong tap for the whole run, the streak resets on a wrong tap and its
// PEAK is reported. `mistakes` is the field the server stores and the teacher
// panel reads, so it must accumulate rather than reset per round.
import * as Phaser from 'phaser';
import BaseScene from '@/phaser/BaseScene';
import { ensureBgMusic, addMuteButton } from '@/phaser/common/audioState';
import {
  makeConfettiSquareTexture,
  makeConfettiTexture,
} from '@/phaser/common/sceneAssets';
import {
  BLOCK_START_INDICES,
  TOTAL_ROUNDS,
  buildRound,
  generateRoundPlan,
  getPromptParts,
  isNumeralRound,
  itemPositions,
  roundEmojiSize,
  wrappedPile,
  gridDims,
} from '@/games/comparing-quantities/levels';
import {
  ITEM_TILE_KEY,
  itemTileScale,
  makeItemTileTexture,
} from '@/games/comparing-quantities/itemTile';
import {
  ensureAllGlyphTextures,
  ensureGlyphTexture,
  glyphScale,
} from '@/games/comparing-quantities/itemGlyphs';
import { CATEGORIES } from '@/games/comparing-quantities/levels';

/**
 * The basket's USABLE INTERIOR for a card of `w` x `h`, in card-local px.
 *
 * Derived from measurements of the ARTWORK rather than of the card, because the
 * art is drawn `artScale` times bigger than the card it sits in. A fraction of
 * the CARD would cover progressively more of the art as artScale grew, so the
 * visible rim would creep inward and eat the pile — the two would silently
 * disagree the moment someone enlarged the basket.
 *
 * @returns {{ w:number, h:number, cy:number, insetTop:number, insetBottom:number }}
 *   `cy` is the interior's centre offset from the card centre.
 */
function basketInterior(w, h) {
  const scale = BASKET_ART.artScale;
  // The drawn art, then its interior as fractions OF THE ART.
  const artW = w * scale;
  const artH = h * scale;
  const artInnerW = artW * (1 - BASKET_ART.artInnerXFrac * 2);
  const artInnerH =
    artH * (1 - BASKET_ART.artInnerTopFrac - BASKET_ART.artInnerBottomFrac);

  // The art is centred on the card, so the interior is too — express its centre
  // as an offset from the card centre.
  const artInnerTop = artH * BASKET_ART.artInnerTopFrac;
  const artInnerBottom = artH * BASKET_ART.artInnerBottomFrac;
  const cy = (artInnerTop - artInnerBottom) / 2;

  // A card can never give back MORE room than it has: the art overflows the card,
  // so clamp the interior to the card's own bounds. Without this, artScale > 1
  // would report an interior wider than the card and a 10-pile would spill over
  // the card's edge.
  return {
    w: Math.min(artInnerW, w),
    h: Math.min(artInnerH, h),
    cy,
    insetTop: artInnerTop,
    insetBottom: artInnerBottom,
  };
}
import { createCompareVoice } from '@/games/comparing-quantities/voice';
import {
  BACKGROUND_ART,
  BACKGROUND_COLOR,
  BASKET_ART,
  CARDS,
  COMPLETE,
  CONFETTI,
  HINT,
  HUD,
  REFERENCE,
  SFX,
  TEDDY,
} from '@/games/comparing-quantities/tuning';

const FONT = 'Fredoka, sans-serif';


// A "same" round stacks its header instead of using three columns — see
// bubbleLeftFor() for why. Kept as a named helper so the intent is explicit
// rather than a bare `round.type === 'same'` scattered through the scene.
function isStackedHeaderRound(round) {
  return !!round && round.type === 'same';
}


// Canvas clear colour for Game.jsx, so the single frame before the background
// image is painted is not a bare canvas.
export { BACKGROUND_COLOR };

// ---------------------------------------------------------------------------
// MIXED-STYLE PROMPT TEXT (the compare-dice-dominoes trick).
//
// Phaser's Text object cannot mix a colour inside one line, and these prompts
// need the keyword in pink and the LONGEST of them ("Which basket has the same
// number of watermelon slices as mine?") needs real word wrapping at 28px. So
// the sentence is laid out by hand into a canvas texture: greedy word wrap over
// styled runs, drawn centred, one texture per round.
//
// A canvas texture is used rather than a RenderTexture because
// RenderTexture.draw() only buffers until its own render pass, and a hidden
// RenderTexture never gets one — the texture would stay blank (see the port
// skill's landmines).
// ---------------------------------------------------------------------------
function makePromptTexture(scene, parts, { key, maxWidth, fontSize, gapPx }) {
  // `fontSize` arrives from tuning.js as a CSS string ('26px'), because that is
  // what Phaser's Text style wants. It CANNOT be used in arithmetic — '26px' *
  // 1.45 is NaN, which made canvas.height NaN and threw a DOMException out of
  // addCanvas. So the pixel value is parsed out once and every calculation below
  // uses the NUMBER while the font declaration keeps the string.
  const sizePx = Number.parseFloat(fontSize);
  if (!Number.isFinite(sizePx) || sizePx <= 0) {
    throw new Error(`makePromptTexture: fontSize must be a px string, got "${fontSize}"`);
  }

  // THE KEYWORD IS DRAWN LARGER, not just in a different colour. "more",
  // "fewer", "same number", "most", "fewest", "bigger" and "smaller" are the
  // word the question turns on; at the sentence's own size it read as one more
  // function word. `size` is per-run so the wrap and the draw both honour it.
  const keywordSize = Math.round(sizePx * TEDDY.keywordScale);

  // EMPTY RUNS ARE DROPPED. A prompt whose `after` is '' (the numeral rounds end
  // on the keyword) would otherwise contribute a gap before nothing.
  const runs = [
    { text: parts.before, color: TEDDY.textColor, size: sizePx },
    { text: parts.keyword, color: TEDDY.keywordColor, size: keywordSize },
    { text: parts.after, color: TEDDY.textColor, size: sizePx },
  ].filter((run) => run.text && run.text.trim().length > 0);

  const canvas = document.createElement('canvas');
  // A measuring context, used ONLY before the canvas is resized. Assigning
  // canvas.width/height RESETS the drawing state, so the same context object is
  // re-fetched for the draw pass below rather than reused.
  const measureCtx = canvas.getContext('2d');
  // Every run is bold: at these sizes a regular weight reads as thin against the
  // white bubble.
  const fontFor = (px) => `bold ${px}px ${FONT}`;

  // Tokenise into words that remember their own colour AND SIZE, so a wrap can
  // never split a colour run or mix two sizes on one line by accident.
  const words = [];
  runs.forEach((run, runIndex) => {
    run.text
      .split(' ')
      .filter((w) => w.length > 0)
      .forEach((word, i) => {
        words.push({
          text: word,
          color: run.color,
          size: run.size,
          font: fontFor(run.size),
          // A wider gap is owed before the FIRST word of a later run, so the
          // enlarged keyword is visibly separated from the sentence around it.
          // Plain spaces are added by the wrap below.
          gapBefore: i === 0 && runIndex > 0 ? gapPx : 0,
        });
      });
  });

  // Greedy wrap. Each line is measured first so the canvas is wide enough for
  // its widest line. A line's height is the TALLEST word on it, because the
  // enlarged keyword sits on the same baseline as the smaller words around it.
  const lines = [];
  let line = { words: [], width: 0, ascent: 0, descent: 0 };
  words.forEach((word) => {
    measureCtx.font = word.font;
    const w = measureCtx.measureText(word.text).width;
    const spaceW = measureCtx.measureText(' ').width;
    const extra = (line.words.length ? spaceW : 0) + word.gapBefore;
    if (line.words.length && line.width + extra + w > maxWidth) {
      lines.push(line);
      line = { words: [], width: 0, ascent: 0, descent: 0 };
    }
    const lead = (line.words.length ? spaceW : 0) + word.gapBefore;

    // Per-WORD metrics, measured at that word's own size. The browser reports
    // the real glyph box, so a 36px keyword reserves 36px of line height even
    // when every other word on the line is 23px.
    const m = measureCtx.measureText(word.text);
    const ascent = m.actualBoundingBoxAscent || word.size * 0.8;
    const descent = m.actualBoundingBoxDescent || word.size * 0.25;
    line.ascent = Math.max(line.ascent, ascent);
    line.descent = Math.max(line.descent, descent);

    line.words.push({ ...word, lead });
    line.width += lead + w;
  });
  if (line.words.length) lines.push(line);

  const textWidth = Math.max(1, Math.ceil(Math.max(...lines.map((l) => l.width))));
  // Vertical breathing room, sized off the LARGER (keyword) type so a big
  // keyword never clips against the bubble edge.
  const leadRoom = Math.ceil(keywordSize * TEDDY.keywordPadFrac);
  // Inter-line gap, again off the sentence size: the keyword's own ascent and
  // descent are already carried per line.
  const lineGap = Math.ceil(sizePx * 0.28);

  const lineBoxes = lines.map((l) => ({
    ...l,
    height: Math.ceil(l.ascent + l.descent),
  }));
  const totalTextH = lineBoxes.reduce((sum, l) => sum + l.height, 0) +
    lineGap * Math.max(0, lineBoxes.length - 1);

  // CLAMPED AND INTEGER. A zero or negative dimension makes addCanvas throw a
  // DOMException (which is exactly what a NaN height did before the sizePx fix),
  // and a fractional one is rounded by the browser in a way that does not match
  // what was measured. Guarding here is cheaper than debugging a blank bubble.
  // No side margin: the bake is exactly as wide as its widest line, and centring
  // is done per line against THIS width. Any margin here would be added equally
  // to both sides and then thrown away by the centring maths.
  const canvasW = Math.max(1, Math.round(textWidth));
  const canvasH = Math.max(1, Math.round(totalTextH + leadRoom * 2));
  canvas.width = canvasW;
  canvas.height = canvasH;

  // Re-fetched AFTER the resize: assigning width/height resets the context's
  // drawing state, so the measuring context above cannot be reused for drawing.
  const drawCtx = canvas.getContext('2d');
  // ALPHABETIC, not middle: a mixed-size line must sit on ONE baseline, which is
  // what 'middle' cannot express — it would centre each word in the line box and
  // make the enlarged keyword float above the small words around it.
  drawCtx.textBaseline = 'alphabetic';
  drawCtx.textAlign = 'left';

  let cursorY = leadRoom;
  lineBoxes.forEach((l) => {
    // CENTRED per line. Each wrapped line is placed so its OWN width sits in the
    // middle of the canvas, which is what makes a one-line question and a
    // three-line question both read as a centred block. The canvas is exactly as
    // wide as the widest line, so that line has no margin and the shorter ones
    // inset themselves symmetrically.
    let x = (canvasW - l.width) / 2;
    // The shared baseline for this line: far enough down that the tallest word's
    // ascent still fits inside the line box.
    const baselineY = cursorY + l.ascent;
    l.words.forEach((word) => {
      x += word.lead;
      drawCtx.font = word.font;
      drawCtx.fillStyle = word.color;
      drawCtx.fillText(word.text, x, baselineY);
      x += drawCtx.measureText(word.text).width;
    });
    cursorY += l.height + lineGap;
  });

  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);

  // The "Alpha-premult and y-flip are deprecated for non-DOM-Element uploads"
  // warning is emitted by Phaser's own canvas-texture upload path (it sets
  // UNPACK_FLIP_Y_WEBGL), not by anything here — Phaser's Text objects trigger
  // the same warning. It is benign and there is no public API in this build to
  // suppress it (`Texture#alphaMode` does not exist; `Phaser.Textures` only
  // exports FilterMode LINEAR/NEAREST). Left alone deliberately.
  return { key, width: canvas.width, height: canvas.height };
}

export default class GameScene extends BaseScene {
  constructor() {
    super('GameScene');
  }

  create() {
    // scene.restart() re-runs create() on the SAME instance, so every piece of
    // run state is re-initialised here rather than in the constructor —
    // otherwise "Play again" would inherit the first run's round and stars.
    this.plan = generateRoundPlan();
    this.roundIndex = 0;
    this.round = buildRound(0, null, this.plan[0]);
    this.phase = 'playing'; // 'playing' | 'revealing' | 'complete'
    this.answered = false;

    // ---- THE SHARED SCORING / WRONG-COUNT SYSTEM -------------------------
    this.stars = 0; // one per COMPLETED round, as in the original
    this.streak = 0; // consecutive first-try rounds
    this.peakStreak = 0; // the PEAK of that run, reported to the server
    this.mistakes = 0; // EVERY wrong tap in the run — never reset per round
    this.hasErred = false; // did THIS round take more than one attempt?
    this.startTime = this.time.now;

    this.hintUsed = false;
    this.promptKey = null;
    // Reset here, NOT only in setTeddySpeaking. scene.restart() reuses the same
    // instance, so a run that ended mid-clip would leave this true — and then the
    // next run's first speakPrompt() would hit the "no change" early return and
    // never light the rings for the rest of the game.
    this.speaking = false;
    this.completePanel = null;
    this.cards = [];
    this.dots = [];

    // The voice drives the speaking highlight: true while a prompt or result clip
    // is audible, false the moment the queue drains or is interrupted.
    this.voice = createCompareVoice(this, {
      onSpeakingChange: (speaking) => this.setTeddySpeaking(speaking),
    });

    // The looping bed. Started here rather than in the preloader so it begins
    // exactly when the first round appears, not while the loader is still up.
    ensureBgMusic(this, SFX.bgMusicVolume);

    // Baked once per scene and reused for every item on every card — see
    // itemTile.js and itemGlyphs.js. Both must exist before the first card is
    // built, and baking the EIGHT category glyphs up front means no round pays a
    // baking cost while the child is waiting.
    makeItemTileTexture(this);
    ensureAllGlyphTextures(this, CATEGORIES);

    this.buildBackdrop();
    this.buildHud();
    this.buildDots();
    this.buildTeddy();
    this.buildBubble();
    this.buildTeddyTapTarget();
    this.buildReference();
    this.buildCards();
    this.buildHint();

    this.refreshRound();

    // A spoken pair must not keep talking after the player has tapped Home, or
    // after a restart mid-sentence. This tears down only the SCENE's own state:
    // the 'compareqty-home' listener belongs to Game.jsx and must survive a
    // restart, or the Home button would be dead for every replay.
    this.events.once('shutdown', () => {
      this.voice?.destroy();
      // The prompt texture is baked per round and is not part of any manifest, so
      // nothing else will ever release it.
      if (this.promptKey && this.textures.exists(this.promptKey)) {
        this.textures.remove(this.promptKey);
      }
      this.promptKey = null;
    });
  }

  // ---------------------------------------------------------------------------
  // BACKDROP — a painted picnic park, COVER-fitted to the canvas.
  //
  // This used to be two stacked gradient rects plus a pass of drifting emoji
  // clouds, sparkles, a pulsing sun and a balloon. The artwork replaces all of
  // it: it already HAS clouds, trees, hills, a fence and a picnic blanket, so
  // emoji scenery on top of painted scenery read as two backgrounds fighting
  // each other.
  //
  // COVER, not stretch: `scale = max(W/artW, H/artH)` on a CENTRED origin fills
  // the frame and crops the overflow. The current art is 1024x1536 — exactly the
  // canvas's 2:3 — so the crop is zero today, but a differently-shaped
  // replacement still fills the screen instead of leaving letterbox bars.
  // ---------------------------------------------------------------------------
  buildBackdrop() {
    const { width: W, height: H } = this.scale;

    const art = this.add
      .image(W / 2, H / 2, BACKGROUND_ART.imageKey)
      .setOrigin(0.5)
      .setDepth(BACKGROUND_ART.depth);

    const frame = this.textures.getFrame(BACKGROUND_ART.imageKey);
    art.setScale(Math.max(W / frame.width, H / frame.height));
  }

  // ---------------------------------------------------------------------------
  // HUD — progress dots, round readout, mute.
  //
  // THERE IS NO TITLE. "Teddy's Picnic Adventure!" restated what the catalogue
  // card already said and cost a whole 50px row the play area needed. Home and the
  // star bar live outside/elsewhere on purpose; see tuning.js.
  // ---------------------------------------------------------------------------
  buildHud() {
    addMuteButton(this, HUD.muteX, HUD.y, { anchor: 'center', depth: HUD.depth });

    this.roundText = this.add
      .text(this.scale.width / 2, HUD.roundLineY, '', {
        fontSize: HUD.roundLineSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HUD.roundLineColor,
      })
      .setOrigin(0.5)
      .setDepth(HUD.depth);
    // A stroke rather than a heavier shadow: Phaser's setShadow has no alpha
    // channel, so a shadow strong enough to read over a cloud also smears across
    // the plain sky.
    this.roundText.setStroke(HUD.roundStroke, HUD.roundStrokeWidth);
    this.roundText.setShadow(0, HUD.shadowOffsetY, HUD.shadowColor, 0, true, true);
  }

  buildDots() {
    // Lay the row out as a list of SLOTS first (dots plus a divider wherever a BLOCK
    // starts), then centre the whole list. Measuring as we go and centring
    // afterwards keeps the row on the canvas centre no matter how many slots there
    // are.
    //
    // One divider per block, not one per half: the run has four teaching steps
    // (compare, match, extreme, numerals) and the dots should show all of them.
    const slots = [];
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      if (BLOCK_START_INDICES.includes(i)) {
        slots.push({ kind: 'divider', width: HUD.dividerW + HUD.dividerGapPx * 2 });
      }
      slots.push({ kind: 'dot', index: i, width: HUD.dotGapPx });
    }

    const totalW = slots.reduce((sum, s) => sum + s.width, 0);
    let x = this.scale.width / 2 - totalW / 2;

    slots.forEach((slot) => {
      if (slot.kind === 'divider') {
        this.add
          .rectangle(
            x + slot.width / 2,
            HUD.dotsY,
            HUD.dividerW,
            HUD.dividerH,
            HUD.dividerColor,
            HUD.dividerAlpha
          )
          .setDepth(HUD.depth);
        x += slot.width;
        return;
      }
      const dot = this.add
        .circle(x + slot.width / 2, HUD.dotsY, HUD.dotRadius, HUD.dotUpcomingColor)
        .setDepth(HUD.depth);
      this.dots.push(dot);
      x += slot.width;
    });

    this.refreshDots();
  }

  refreshDots() {
    this.dots.forEach((dot, i) => {
      this.tweens.killTweensOf(dot);
      dot.setScale(1);
      if (i < this.roundIndex) {
        dot.setFillStyle(HUD.dotDoneColor, 1);
      } else if (i === this.roundIndex) {
        dot.setFillStyle(HUD.dotCurrentColor, 1);
        this.tweens.add({
          targets: dot,
          scale: HUD.dotPulseScale,
          duration: HUD.dotPulseMs,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      } else {
        dot.setFillStyle(HUD.dotUpcomingColor, HUD.dotUpcomingAlpha);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // TEDDY — the bear asking the question, plus his streak badge.
  //
  // His y is TEDDY.rowY, the same centre line the bubble uses, so the two are
  // always vertically aligned no matter how tall the question is.
  // ---------------------------------------------------------------------------
  /**
   * The mascot's on-screen box, derived from TEDDY.drawH and the image's own
   * aspect. ONE definition, used by buildTeddy() and by bubbleRegion() — the two
   * must never disagree about how wide the bear is, or the prompt would overlap
   * him again.
   *
   * @returns {{ w:number, h:number, scale:number }}
   */
  teddyBox() {
    const frame = this.textures.getFrame(TEDDY.imageKey);
    const scale = TEDDY.drawH / frame.height;
    return { w: frame.width * scale, h: TEDDY.drawH, scale };
  }

  buildTeddy() {
    const cx = TEDDY.x;

    // THE DRAWN BOX. drawH is the height of the whole image; the frame supplies
    // the aspect, so this stays correct if the artwork is ever replaced.
    const { w: drawW, scale } = this.teddyBox();

    // The halo: a wide faint ELLIPSE behind a tighter brighter one. Ellipses
    // rather than the circles a glyph needed, because he is portrait — a circle
    // either pokes far above his hat or leaves his feet floating.
    this.teddyHaloOuter = this.add
      .ellipse(
        cx,
        TEDDY.rowY,
        drawW * TEDDY.haloWFrac * TEDDY.haloOuterScale,
        TEDDY.drawH * TEDDY.haloHFrac * TEDDY.haloOuterScale,
        TEDDY.haloColor,
        TEDDY.haloOuterAlpha
      )
      .setDepth(TEDDY.depth - 2);
    this.teddyHalo = this.add
      .ellipse(
        cx,
        TEDDY.rowY,
        drawW * TEDDY.haloWFrac,
        TEDDY.drawH * TEDDY.haloHFrac,
        TEDDY.haloColor,
        TEDDY.haloAlpha
      )
      .setDepth(TEDDY.depth - 1);

    // THE MASCOT IMAGE. Scaled explicitly rather than with setDisplaySize,
    // because startTeddyIdle() tweens `y` on this object and shakeTeddy() tweens
    // `angle` — neither touches scale, but keeping one explicit scale is the
    // pattern that already protects the item tiles from a similar trap.
    // THE SPEAKING RINGS — a SECOND, dedicated pair behind the resting halos.
    //
    // They exist as separate objects for one hard reason: startTeddyIdle() and
    // shakeTeddy() both call `killTweensOf` on the halos, and Phaser's
    // killTweensOf takes a TARGET only — there is no property filter. Putting the
    // highlight on the halos meant every round entry and every wrong tap silently
    // killed it mid-pulse. These rings are never in that targets array, so the
    // highlight is untouchable by either animation.
    //
    // OFF-SWITCH: `setVisible(false)`, NOT alpha 0.
    //
    // A Phaser Shape has TWO alphas — `fillAlpha` (the colour's own alpha) and the
    // GameObject's `alpha` — and the WebGL renderer MULTIPLIES them:
    //
    //     FillPathWebGL.js:  getTintAppendFloatAlpha(src.fillColor, src.fillAlpha * alpha)
    //
    // So a ring built with fillAlpha 0 is invisible no matter what `alpha` is
    // tweened to: 0 x anything = 0. That is exactly why the first version of this
    // highlight did nothing at all. The fill is now fully opaque (1) and visibility
    // is controlled by the GameObject, so an `alpha` tween has the whole 0..1
    // range to work with.
    this.speakHalo = this.add
      .ellipse(cx, TEDDY.rowY, drawW * TEDDY.haloWFrac, TEDDY.drawH * TEDDY.haloHFrac, TEDDY.haloColor, 1)
      .setDepth(TEDDY.depth - 3)
      .setVisible(false)
      .setAlpha(0);
    this.speakHaloOuter = this.add
      .ellipse(
        cx,
        TEDDY.rowY,
        drawW * TEDDY.haloWFrac * TEDDY.haloOuterScale,
        TEDDY.drawH * TEDDY.haloHFrac * TEDDY.haloOuterScale,
        TEDDY.haloColor,
        1
      )
      .setDepth(TEDDY.depth - 4)
      .setVisible(false)
      .setAlpha(0);

    this.teddy = this.add
      .image(cx, TEDDY.rowY, TEDDY.imageKey)
      .setOrigin(0.5)
      .setScale(scale)
      .setDepth(TEDDY.depth);

    // The streak badge is positioned from his DRAWN SIZE, so it keeps the same
    // relationship to the artwork at any drawH.
    this.teddyBadge = this.add
      .text(
        cx + drawW * TEDDY.streakBadgeXFrac,
        TEDDY.rowY + TEDDY.drawH * TEDDY.streakBadgeYFrac,
        '',
        {
          fontSize: TEDDY.streakBadgeSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: '#ffffff',
          backgroundColor: '#fb923c',
          padding: { left: 8, right: 8, top: 2, bottom: 2 },
        }
      )
      .setOrigin(0.5)
      .setDepth(TEDDY.depth + 1)
      .setVisible(false);

    this.startTeddyIdle();
  }

  /**
   * TAP TEDDY TO HEAR THE QUESTION AGAIN.
   *
   * Deliberately a BIG target: a small finger aiming at a bear beside a busy
   * prompt should not have to land exactly on him. It is a separate transparent
   * Rectangle rather than input on the image, because the image is the thing
   * being animated (bob + shake) and its hit box would move with it.
   *
   * Guarded during a transition, so a stray tap while the round is leaving cannot
   * replay a question that is already on its way out.
   */
  buildTeddyTapTarget() {
    const { w, h } = this.teddyBox();
    const hitW = w * (1 + TEDDY.replayHitPadFrac * 2);
    const hitH = h * (1 + TEDDY.replayHitPadFrac * 2);

    const hit = this.add
      .rectangle(TEDDY.x, TEDDY.rowY, hitW, hitH, 0x000000, 0)
      .setDepth(TEDDY.depth + 2)
      .setInteractive({ useHandCursor: true });

    hit.on('pointerup', () => {
      if (this.phase !== 'playing' && this.phase !== 'revealing') return;
      this.voice.speakPrompt(this.round);
    });

    this.teddyHit = hit;
  }

  /**
   * THE SPEAKING HIGHLIGHT.
   *
   * While a clip plays, both halos behind Teddy brighten and swell, on two
   * different periods so they beat against each other instead of blinking as one
   * disc — the picture-book cue for "this is who is talking".
   *
   * It animates the HALOS, never the mascot image itself: scaling the image would
   * have to share `scale` with the aspect-derived base scale set in buildTeddy,
   * and a tween targeting an absolute value would squash him (the same trap that
   * hit the item tiles). The halos have no such base scale to preserve.
   */
  setTeddySpeaking(speaking) {
    if (!this.speakHalo || !this.speakHaloOuter) return;
    if (this.speaking === speaking) return;
    this.speaking = speaking;

    // Kill the previous pass first, or a fast replay stacks tweens on one object.
    // THE RINGS ARE THE TARGETS, never the resting halos: startTeddyIdle() and
    // shakeTeddy() kill everything on the halos, and killTweensOf has no property
    // filter, so the highlight would die on every round entry.
    this.tweens.killTweensOf([this.speakHalo, this.speakHaloOuter]);

    // The highlight's peak alpha is derived from the RESTING halo alphas, so it
    // can never read dimmer than the idle state and the two stay in proportion if
    // the idle values are retuned.
    //
    // SPEAKING OPACITY is a bright, clearly visible ring — 0.44 and 0.21 for the
    // current tuning. It is deliberately NOT the resting alphas: those are subtle
    // by design, and a highlight that reads as "slightly less subtle than before"
    // is a highlight nobody notices.
    const innerPeak = TEDDY.haloAlpha * TEDDY.speakHaloAlphaMul;
    const outerPeak = TEDDY.haloOuterAlpha * TEDDY.speakHaloOuterAlphaMul;

    if (!speaking) {
      // Settle to ZERO, not to the resting alpha — these rings are highlight-only
      // and must be invisible when nobody is talking. Driven explicitly rather
      // than relying on a yoyo, so an interrupted clip still ends exactly at rest
      // instead of freezing mid-pulse at whatever alpha it had reached.
      //
      // `onComplete` hides them, so an invisible ring is not left drawing every
      // frame for the rest of the run.
      [this.speakHalo, this.speakHaloOuter].forEach((ring) => {
        this.tweens.add({
          targets: ring,
          alpha: 0,
          scaleX: 1,
          scaleY: 1,
          duration: TEDDY.speakSettleMs,
          ease: 'Sine.easeOut',
          onComplete: () => {
            if (!this.speaking) ring.setVisible(false);
          },
        });
      });
      return;
    }

    // VISIBLE BEFORE ANY ALPHA WORK. These rings are hidden when idle (see
    // buildTeddy), so tweening alpha on a hidden object animates nothing at all.
    this.speakHalo.setVisible(true);
    this.speakHaloOuter.setVisible(true);

    // THE BREATH IS FLOOR -> PEAK, NOT 0 -> PEAK.
    //
    // Tweening from the current alpha (0) up to the peak and yoyoing back means
    // the ring is only visibly lit for an instant each cycle and spends most of it
    // near invisible — a flicker, not a glow. `speakPulseFloor` is the fraction of
    // the peak the ring never drops below, so it stays clearly lit for the WHOLE
    // clip and just breathes inside that range.
    const floor = TEDDY.speakPulseFloor;
    this.tweens.add({
      targets: this.speakHalo,
      alpha: { from: innerPeak * floor, to: innerPeak },
      scaleX: { from: 1, to: TEDDY.speakHaloScale },
      scaleY: { from: 1, to: TEDDY.speakHaloScale },
      duration: TEDDY.speakHaloPulseMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.tweens.add({
      targets: this.speakHaloOuter,
      alpha: { from: outerPeak * floor, to: outerPeak },
      scaleX: { from: 1, to: TEDDY.speakHaloScale },
      scaleY: { from: 1, to: TEDDY.speakHaloScale },
      duration: TEDDY.speakHaloOuterPulseMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  startTeddyIdle() {
    // The halo bobs WITH him, so it reads as attached to the character rather
    // than as a static pool he floats over.
    const targets = [this.teddy, this.teddyHalo, this.teddyHaloOuter].filter(Boolean);
    this.tweens.killTweensOf(targets);
    targets.forEach((t) => t.setY(TEDDY.rowY));
    this.tweens.add({
      targets,
      y: TEDDY.rowY - TEDDY.bobPx,
      duration: TEDDY.bobMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  shakeTeddy() {
    const targets = [this.teddy, this.teddyHalo, this.teddyHaloOuter].filter(Boolean);
    this.tweens.killTweensOf(targets);
    this.teddy.setY(TEDDY.rowY);
    this.tweens.add({
      targets,
      angle: { from: -TEDDY.shakeDeg, to: TEDDY.shakeDeg },
      duration: TEDDY.shakeMs,
      yoyo: true,
      repeat: TEDDY.shakeRepeats,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.teddy.setAngle(0);
        this.startTeddyIdle();
      },
    });
  }

  refreshBadge() {
    const show = this.streak >= TEDDY.streakBadgeMin;
    this.teddyBadge.setVisible(show);
    if (show) this.teddyBadge.setText(`\uD83D\uDD25${this.streak}`);
  }

  // ---------------------------------------------------------------------------
  // PROMPT BUBBLE — a rounded white card with a tail pointing up at Teddy, sized
  // to whatever the baked prompt texture needs.
  // ---------------------------------------------------------------------------
  buildBubble() {
    this.bubbleBg = this.add.graphics().setDepth(TEDDY.bubbleDepth);
    // The prompt image is created LAZILY, on the first setBubblePrompt: a Phaser
    // Image needs a real texture key at construction and the first prompt texture
    // does not exist yet. It also MUST be an Image, not a Text — a Text object
    // cannot be switched to a baked texture with setTexture().
    this.bubbleImage = null;
    this.wrongText = null;
  }

  setBubblePrompt(round) {
    const parts = getPromptParts(round);
    // The wrap width depends on THIS round's bubble left edge, which moves right
    // when Teddy's basket occupies the column beside him.
    const innerMax = this.bubbleMaxW(round) - TEDDY.bubblePaddingX * 2;

    // A MONOTONIC key per bake. Reusing a per-round key would mean removing a
    // texture the live Image is still displaying before the replacement exists,
    // and Phaser does not tolerate a texture being pulled out from under a frame.
    // The old one is therefore dropped by showBubble AFTER the swap.
    this.promptBakeId = (this.promptBakeId || 0) + 1;
    const key = `prompt-q2-${this.promptBakeId}`;
    const baked = makePromptTexture(this, parts, {
      key,
      maxWidth: innerMax,
      fontSize: TEDDY.textSize,
      gapPx: TEDDY.partGapPx,
    });

    this.showBubble(baked.width, baked.height, baked.key, round);
  }

  setBubbleWrong() {
    const round = this.round;
    // Reuse the same bubble geometry; only the words change. The wrong line is
    // one short sentence, so it needs no baking beyond a plain Text.
    if (this.wrongText) this.wrongText.destroy();
    this.wrongText = this.add
      .text(0, 0, TEDDY.wrongText, {
        fontSize: TEDDY.textSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: TEDDY.wrongTextColor,
      })
      .setOrigin(0, 0.5)
      .setDepth(TEDDY.bubbleDepth + 1);

    const w = TEDDY.centrePrompt
      ? Math.max(TEDDY.centredBubbleMinW, Math.min(this.bubbleMaxW(round), this.wrongText.width + TEDDY.bubblePaddingX * 2))
      : Math.min(this.bubbleMaxW(round), this.wrongText.width + TEDDY.bubblePaddingX * 2);
    const h = Math.max(TEDDY.bubbleMinH, this.wrongText.height + TEDDY.bubblePaddingY * 2);
    this.drawBubble(w, h, round);

    // Centred, to match the prompt: the bubble's centre is the region's centre, or
    // the round's left edge plus padding when left-aligned.
    const wrongX = TEDDY.centrePrompt
      ? this.bubbleCentreX(round)
      : this.bubbleLeftFor(round) + TEDDY.bubblePaddingX;
    this.wrongText
      .setOrigin(TEDDY.centrePrompt ? 0.5 : 0, 0.5)
      .setPosition(wrongX, this.bubbleRowYFor(round));
    if (this.bubbleImage) this.bubbleImage.setVisible(false);
  }

  // A "same" round STACKS its header: Teddy and his basket share one row, and the
  // question gets the full width underneath.
  //
  // Three columns side by side was built and measured, and it was worse: with the
  // basket stealing the middle the text column fell to 244-314px and the longest
  // prompt broke with a dangling "the" / "of" ending a line. Broken text on the
  // round whose sentence is already hardest is not a trade worth making for a
  // horizontal basket.
  bubbleLeftFor(round) {
    return round && round.type === 'same' ? TEDDY.sameBubbleLeft : TEDDY.bubbleLeft;
  }

  // The centre line the bubble sits on. On a stacked header it is pushed BELOW
  // the teddy/basket row; otherwise it shares Teddy's line.
  bubbleRowYFor(round) {
    return round && round.type === 'same' ? TEDDY.sameBubbleRowY : TEDDY.rowY;
  }

  /**
   * The horizontal REGION the bubble lives in, for this round.
   *
   * A centred prompt is centred in THIS region, not in the whole canvas. Centring
   * on the canvas centre (360) was the alignment bug: a wide prompt produced a
   * bubble starting at x≈84, which covered the bear completely. The region starts
   * to the right of whatever occupies the left column — Teddy on a normal round,
   * Teddy plus his basket on a "same" round.
   */
  bubbleRegion(round) {
    if (isStackedHeaderRound(round)) {
      // Teddy and his basket share the row ABOVE, so the bubble gets the full
      // width below them.
      return { left: TEDDY.bubbleLeft, right: TEDDY.bubbleRight };
    }
    // Normal round: clear Teddy's DRAWN EDGE, which is wider than the frame's
    // ink because of the artwork's transparent margin — the same box buildTeddy()
    // places. Reading the emoji size here was the mismatch that let a prompt
    // cover the character.
    const { w: drawW } = this.teddyBox();
    const teddyEdge = TEDDY.x + drawW / 2;
    return {
      left: teddyEdge + TEDDY.bubbleGapFromTeddy,
      right: TEDDY.bubbleRight,
    };
  }

  // The widest the bubble may grow: the width of its region.
  bubbleMaxW(round) {
    const region = this.bubbleRegion(round);
    return region.right - region.left;
  }

  // The x the bubble is CENTRED on.
  bubbleCentreX(round) {
    // On a stacked ("same") round the bubble's tail points UP at Teddy's basket,
    // so the bubble is centred under the BASKET rather than under the whole region
    // — otherwise the tail lands off to one side of what it is pointing at.
    if (isStackedHeaderRound(round)) return REFERENCE.x;
    const region = this.bubbleRegion(round);
    return (region.left + region.right) / 2;
  }

  // The tallest the baked prompt may be on this round before it is scaled down.
  bubbleMaxTextH(round) {
    return round && round.type === 'same'
      ? TEDDY.sameBubbleMaxTextH
      : TEDDY.bubbleMaxTextH;
  }

  showBubble(texW, texH, textureKey, round = null) {
    if (this.wrongText) {
      this.wrongText.destroy();
      this.wrongText = null;
    }

    // A CENTRED prompt makes the bubble shrink to its longest line, with a floor
    // so a very short question still reads as a speech bubble rather than a chip.
    const textW = Math.min(this.bubbleMaxW(round), texW + TEDDY.bubblePaddingX * 2);
    const w = TEDDY.centrePrompt
      ? Math.max(TEDDY.centredBubbleMinW, textW)
      : Math.min(this.bubbleMaxW(round), texW + TEDDY.bubblePaddingX * 2);
    const h = Math.max(TEDDY.bubbleMinH, texH + TEDDY.bubblePaddingY * 2);
    this.drawBubble(w, h, round);

    // The prompt image is placed by its CENTRE, so it sits in the middle of the
    // bubble however wide the bubble had to grow. The centre is the REGION's
    // centre — the space right of Teddy — not the canvas centre.
    const textX = TEDDY.centrePrompt
      ? this.bubbleCentreX(round)
      : this.bubbleLeftFor(round) + w / 2;

    // Swap first, THEN release the texture the old frame was pointing at.
    const previousKey = this.promptKey;
    // A stacked ("same") header puts the bubble BELOW the teddy/basket row.
    const rowY = this.bubbleRowYFor(round);
    // ORIGIN FOLLOWS THE ALIGNMENT. Centred text is placed by its middle; the
    // left-aligned fallback keeps origin 0 so it still starts at the bubble's
    // left edge.
    const originX = TEDDY.centrePrompt ? 0.5 : 0;
    if (!this.bubbleImage) {
      this.bubbleImage = this.add
        .image(textX, rowY, textureKey)
        .setOrigin(originX, 0.5)
        .setDepth(TEDDY.bubbleDepth + 1);
    } else {
      this.bubbleImage.setTexture(textureKey);
      this.bubbleImage.setOrigin(originX, 0.5).setPosition(textX, rowY);
    }

    // THE HEIGHT CLAMP. textSize is chosen so the expected prompt fits, but font
    // metrics are not something this file controls: a fallback font or a replaced
    // Fredoka could widen every glyph enough to add another line. Scaling the
    // baked text down is the only way to guarantee the header row never grows past
    // its budget and collides with the cards below — which is the exact bug this
    // clamp exists to make impossible.
    const maxH = this.bubbleMaxTextH(round);
    const textH = this.bubbleImage.height;
    if (textH > maxH) {
      this.bubbleImage.setScale(maxH / textH);
    } else {
      this.bubbleImage.setScale(1);
    }

    this.bubbleImage.setVisible(true);
    this.promptKey = textureKey;

    if (previousKey && previousKey !== textureKey && this.textures.exists(previousKey)) {
      this.textures.remove(previousKey);
    }
  }

  /**
   * The bubble body: a rounded rect with a tail pointing back at Teddy.
   *
   * WITH A CENTRED PROMPT the bubble is centred on the canvas and its width
   * follows the sentence, so a short question gets a small bubble and the longest
   * one gets a wide one. The left-aligned layout instead pinned the left edge and
   * grew rightward; both are supported, because `TEDDY.centrePrompt` decides.
   */
  drawBubble(w, h, round = null) {
    const cy = this.bubbleRowYFor(round);
    const top = cy - h / 2;
    const left = TEDDY.centrePrompt
      ? this.bubbleCentreX(round) - w / 2
      : this.bubbleLeftFor(round);

    this.bubbleBg.clear();
    // A soft drop shadow first, so the bubble lifts off the sky instead of
    // sitting flush on it.
    this.bubbleBg.fillStyle(0x0b4a6e, TEDDY.bubbleShadowAlpha);
    this.bubbleBg.fillRoundedRect(
      left,
      top + TEDDY.bubbleShadowDrop,
      w,
      h,
      TEDDY.bubbleRadius
    );

    this.bubbleBg.fillStyle(TEDDY.bubbleColor, TEDDY.bubbleAlpha);
    this.bubbleBg.fillRoundedRect(left, top, w, h, TEDDY.bubbleRadius);

    if (isStackedHeaderRound(round)) {
      // STACKED header: the bubble is a full-width row BELOW Teddy and his
      // basket, so its tail points UP at them instead of sideways at the bear.
      // It is anchored under the BASKET, because on this round the basket is what
      // the question is about.
      //
      // `stackedTailH`, not `tailH`: this tail competes with the basket for the
      // same vertical gap, so it is deliberately shorter than the sideways one.
      const tipX = REFERENCE.x;
      this.bubbleBg.fillTriangle(
        tipX - TEDDY.tailW / 2,
        top + 2,
        tipX + TEDDY.tailW / 2,
        top + 2,
        tipX,
        top - TEDDY.stackedTailH
      );
      return;
    }

    // Normal header: the tail is a triangle on the LEFT edge, pointing at Teddy.
    // Overlapped by 2px so it joins the body with no seam.
    this.bubbleBg.fillTriangle(
      left + 2,
      cy - TEDDY.tailH / 2,
      left + 2,
      cy + TEDDY.tailH / 2,
      left - TEDDY.tailW,
      cy
    );
  }

  // ---------------------------------------------------------------------------
  // REFERENCE BASKET — "Teddy's basket", only on a "same" round.
  // ---------------------------------------------------------------------------
  /**
   * Teddy's basket, in the MIDDLE COLUMN of the "same" round header.
   *
   * Everything here is drawn in CONTAINER-LOCAL coordinates with the basket's
   * centre at (0,0), so the whole element can be moved by changing ONE value
   * (`REFERENCE.x` / `REFERENCE.y`) rather than six. That is what makes "put it
   * beside the bear" a tuning change instead of a rewrite.
   */
  buildReference() {
    this.refContainer = this.add
      .container(REFERENCE.x, REFERENCE.y)
      .setDepth(REFERENCE.depth)
      .setVisible(false);

    // Drawn at the SAME size as an answer card — this is the one universal basket.
    const halfW = CARDS.cardW / 2;
    const halfH = CARDS.cardH / 2;

    // THE SAME ARTWORK AS AN ANSWER CARD. A faint halo behind it, then the basket
    // image cover-fitted to the box — so Teddy's basket and every answer basket
    // are literally the same drawn object, not two drawings that resemble each
    // other.
    const halo = this.add.graphics();
    halo.fillStyle(BASKET_ART.shadowColor, BASKET_ART.shadowAlpha);
    halo.fillRoundedRect(
      -halfW,
      -halfH + BASKET_ART.shadowDropPx,
      CARDS.cardW,
      CARDS.cardH,
      CARDS.radius
    );
    this.refContainer.add(halo);

    const art = this.add.image(0, 0, BASKET_ART.imageKey);
    const frame = this.textures.getFrame(BASKET_ART.imageKey);
    const cover = Math.max(CARDS.cardW / frame.width, CARDS.cardH / frame.height);
    // Same `artScale` as an answer card, so the two kinds of basket stay the same
    // size and the same amount of rim.
    art.setScale(cover * BASKET_ART.artScale);
    this.refContainer.add(art);

    // The label, as a rounded PILL rather than a square Text background, sitting
    // ABOVE the basket (container-local negative y) rather than over its face, so
    // no item is ever hidden behind the name plate.
    const labelProbe = this.add
      .text(0, 0, REFERENCE.label, {
        fontSize: REFERENCE.labelSize,
        fontFamily: FONT,
        fontStyle: 'bold',
      })
      .setVisible(false);
    const labelW = labelProbe.width + REFERENCE.labelPadX * 2;
    const labelH = labelProbe.height + REFERENCE.labelPadY * 2;
    labelProbe.destroy();

    const labelLocalY = REFERENCE.labelY - REFERENCE.y;

    const pill = this.add.graphics();
    pill.fillStyle(0x000000, REFERENCE.shadowAlpha);
    pill.fillRoundedRect(
      -labelW / 2,
      labelLocalY - labelH / 2 + REFERENCE.shadowDrop,
      labelW,
      labelH,
      labelH / 2
    );
    pill.fillStyle(0xffffff, 1);
    pill.fillRoundedRect(-labelW / 2, labelLocalY - labelH / 2, labelW, labelH, labelH / 2);
    this.refContainer.add(pill);

    this.refLabel = this.add
      .text(0, labelLocalY, REFERENCE.label, {
        fontSize: REFERENCE.labelSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: REFERENCE.labelColor,
      })
      .setOrigin(0.5);
    this.refContainer.add(this.refLabel);
  }

  refreshReference(round) {
    // The emoji inside the reference basket are torn down and rebuilt only when
    // the round actually needs a reference.
    if (this.refItems) {
      this.refItems.forEach((item) => item.destroy());
      this.refItems = null;
    }

    if (round.type !== 'same') {
      this.refContainer.setVisible(false);
      return;
    }

    this.refContainer.setVisible(true);

    // The items go in the VISIBLE box: inset from the sides, and pushed below
    // the rim so no glyph sits on the basket's lip. All values are
    // CONTAINER-LOCAL, so moving the basket is one tuning edit.
    //
    // Divided by `paddedRatio` for the same reason the cards are: a padded glyph
    // is taller than its font size, and that whole box has to fit.
    // THE BASKET SIZE COMES FROM CARDS, so Teddy's basket and an answer card are
    // literally the same size and can never drift apart in tuning.
    const basketW = CARDS.cardW;
    const basketH = CARDS.cardH;
    const paddedRatio = 1 + (CARDS.padTopPct + CARDS.padBottomPct) / 100;
    // Same artwork, same interior derivation as an answer card.
    const interior = basketInterior(basketW, basketH);
    const w = interior.w;
    const realH = interior.h;
    const h = realH / paddedRatio;

    // A WRAPPED pile, up to `maxColsPerRow` (5) per row. That is still the
    // deliberate break from the answer cards' 3-wide piles, but it no longer
    // forces 8-10 items onto ONE line, which shrank each glyph to the point of
    // being uncountable. 1-5 stay on a single row; 6-10 become 5 + a centred tail.
    const pile = wrappedPile(round.target, w, h, REFERENCE.maxColsPerRow, {
      min: REFERENCE.emojiSizeMin,
      max: REFERENCE.emojiSizeMax,
      fillRatio: CARDS.emojiFillRatio,
    });
    const points = pile.positions;
    const refSize = pile.size;

    // The interior's centre, from the shared helper.
    const contentCy = interior.cy;

    this.refItems = points.map((p, i) => {
      // TEDDY'S PILE GETS THE SAME STICKERS as the answer cards. They are not
      // decoration: if his basket used bare glyphs and the answers used tiles,
      // the two sides would not look comparable, which is exactly what the child
      // is being asked to judge.
      //
      // setScale, not setDisplaySize — see itemTileScale().
      const tile = this.add
        .image(p.x, contentCy + p.y, ITEM_TILE_KEY)
        .setOrigin(0.5)
        .setScale(itemTileScale(refSize));

      // A reusable Image, not a Text — see itemGlyphs.js. Teddy's basket is drawn
      // on every "same" round, so it paid the per-item canvas cost too.
      const item = this.add
        .image(p.x, contentCy + p.y, ensureGlyphTexture(this, round.category))
        .setOrigin(0.5)
        .setScale(glyphScale(refSize))
        // A single row reads better UPRIGHT: the loose tilt the cards use is what
        // makes a scattered pile look hand-placed, but on one line it just makes
        // the row look untidy.
        .setAngle(0);

      // A two-object entry, so destroy() on refreshReference tears both down.
      // The CONTAINER scale is the animation's own 0.7 -> 1, which multiplies the
      // tile's and glyph's local scales rather than replacing them.
      const pair = this.add.container(0, 0, [tile, item]);
      this.refContainer.add(pair);

      // The pile drops in, staggered, exactly like the answer cards.
      pair.setAlpha(0).setScale(0.7);
      this.tweens.add({
        targets: pair,
        alpha: 1,
        scale: 1,
        delay: i * 45,
        duration: 220,
        ease: 'Back.easeOut',
      });
      return pair;
    });
  }

  // ---------------------------------------------------------------------------
  // CARDS — two or three whole-card tap targets.
  //
  // The card body is a Graphics draw; the TAP TARGET is a transparent Rectangle
  // sized to the card and added INSIDE the container. A Container's own
  // setInteractive derives a hit shape from a texture it does not have, so the
  // hit area would not match what is drawn — the rectangle is the reliable
  // pattern (same as createPillButton).
  // ---------------------------------------------------------------------------
  buildCards() {
    // Nothing to build up front: the cards are per-round and rebuilt in
    // buildCardsForRound. They are added DIRECTLY to the scene rather than into a
    // layer container, because a nested container misaligns its children's input
    // transforms — and a card's whole face is its hit area.
  }

  destroyCards() {
    this.cards.forEach((card) => {
      // The object reveal lives on the SCENE (it sits outside the card), so it is
      // not covered by destroying the card container — it must go explicitly.
      card.objectReveal?.destroy(true);
      card.container.destroy(true);
    });
    this.cards = [];
  }

  /**
   * The CENTRE POINTS of each basket card for a round.
   *
   * TWO layouts, ONE card size:
   *
   *   2 baskets   [ left ][ right ]            — one row, centred in the band
   *   3 baskets   [ left ][ right ]
   *               [      centre      ]          — two on top, one centred below
   *
   * Both use `CARDS.cardW` x `CARDS.cardH`. A basket must look the same size in
   * every round: a child who has just learned how big a basket is should not have
   * it resize under them, and two different sizes made the 3-basket round feel
   * like a different game.
   *
   * Pure geometry, used by both the builder and the transition, so a card can
   * never be drawn in one place and animated to another.
   */
  cardCentres(n, bandTop) {
    const { cardW, cardH, gapPx, sideMargin } = CARDS;
    const left = sideMargin + cardW / 2;
    const right = left + cardW + gapPx;
    const centreX = this.scale.width / 2;

    if (n >= 3) {
      // Two rows. Centre the PAIR of rows vertically in the band.
      const rowsH = cardH * 2 + gapPx;
      const topRowY = bandTop + (CARDS.bandBottom - bandTop - rowsH) / 2 + cardH / 2;
      const bottomRowY = topRowY + cardH + gapPx;
      return [
        { x: left, y: topRowY },
        { x: right, y: topRowY },
        { x: centreX, y: bottomRowY },
      ];
    }

    // One row, centred vertically.
    const y = bandTop + (CARDS.bandBottom - bandTop) / 2;
    return [
      { x: left, y },
      { x: right, y },
    ];
  }

  buildCardsForRound(round, { animate = true } = {}) {
    this.destroyCards();

    // A "same" round STACKS its header (bear + basket, then the question below),
    // so it genuinely has more content above the cards and they start lower.
    const stacked = isStackedHeaderRound(round);
    const bandTop = stacked ? CARDS.stackedHeaderBandTop : CARDS.bandTop;

    const cardW = CARDS.cardW;
    const cardH = CARDS.cardH;

    // ONE glyph size for the whole round, taken from the DENSEST basket. Sizing
    // each card independently would draw big glyphs in the 2-item basket and
    // small ones in the 5-item basket, which teaches "bigger picture = more".
    //
    // THE PADDING IS PART OF THE GLYPH'S FOOTPRINT. A padded Text occupies
    // (fontSize + padTop + padBottom) vertically, and that whole box is what has
    // to fit the cell — so the cell is divided by the PADDED ratio, not by a bare
    // font size with the padding subtracted separately. Subtracting it twice is
    // what made an earlier build overflow.
    // THE CONTENT BOX COMES FROM THE ARTWORK's usable interior, not from a rim
    // height. Shared with buildCard() via basketInterior() so the sizing pass and
    // the drawing pass can never disagree about how much room there is.
    const interior = basketInterior(cardW, cardH);
    // How much taller a padded glyph is than its font size, as a multiplier.
    const paddedRatio = 1 + (CARDS.padTopPct + CARDS.padBottomPct) / 100;
    const emojiSize = roundEmojiSize(
      round.baskets.map((b) => b.count),
      interior.w,
      interior.h / paddedRatio,
      {
        min: CARDS.emojiMin,
        max: CARDS.emojiMax,
        fillRatio: CARDS.emojiFillRatio,
      }
    );
    // Overflow guard, checked PER SHAPE. Each grid shape is a (cols, rows) PAIR —
    // a 10-pile is 5x2 — so the widest column count and the tallest row count must
    // never be multiplied together: that describes a 5x3 grid that does not exist
    // and reports a fault where there is none.
    const contentW = interior.w;
    const contentH = interior.h;
    round.baskets.forEach((basket) => {
      const { cols, rows } = gridDims(basket.count);
      const needW = cols * emojiSize;
      const needH = rows * emojiSize * paddedRatio;
      if (needW > contentW + 0.5 || needH > contentH + 0.5) {
        // Report rather than silently clip. Unreachable given the tuning, and a
        // console warning is far cheaper than a mystery cropped basket.
        console.warn(
          `[comparing-quantities] pile of ${basket.count} may overflow: ${cols}x${rows} needs ` +
            `${Math.round(needW)}x${Math.round(needH)}, content is ${contentW}x${contentH}`
        );
      }
    });

    const centres = this.cardCentres(round.baskets.length, bandTop);

    round.baskets.forEach((basket, i) => {
      const { x, y } = centres[i];
      this.cards.push(
        this.buildCard(x, y, cardW, cardH, basket, round, emojiSize)
      );
    });

    if (animate) this.popCardsIn();
  }

  // The cards pop in one after another, so the eye is led left to right and then
  // down to the centred third.
  popCardsIn(delayBase = 0) {
    this.cards.forEach((card, i) => {
      this.tweens.killTweensOf(card.container);
      card.container.setScale(0.82).setAlpha(0);
      this.tweens.add({
        targets: card.container,
        scale: 1,
        alpha: 1,
        duration: 260,
        delay: delayBase + i * 70,
        ease: 'Back.easeOut',
      });
    });
  }

  buildCard(cx, cy, w, h, basket, round, emojiSize) {
    const container = this.add.container(cx, cy).setDepth(CARDS.depth);

    // ---- body: soft halo + the basket ARTWORK ----------------------------
    // The old hand-drawn body (lime gradient, two weave line sets, a rim band and
    // a border) is REPLACED by the image. A faint rounded halo sits behind it
    // because the art has a transparent surround and would otherwise fade into
    // the pale sky.
    const halo = this.add.graphics();
    halo.fillStyle(BASKET_ART.shadowColor, BASKET_ART.shadowAlpha);
    halo.fillRoundedRect(-w / 2, -h / 2 + BASKET_ART.shadowDropPx, w, h, CARDS.radius);
    container.add(halo);

    const art = this.add.image(0, 0, BASKET_ART.imageKey);
    // COVER fit: the larger of the two ratios, so the art always FILLS the box
    // and crops the overflow instead of letterboxing or squashing — then
    // `artScale` on top, so the basket can be drawn slightly larger than its card
    // and its rim puffs out past the card edge.
    //
    // The CURRENT art is the same 321x190 aspect as the card, so cover is 1 and
    // artScale is the only thing actually resizing it; the cover term is what
    // keeps a differently-shaped replacement filling the box.
    const frame = this.textures.getFrame(BASKET_ART.imageKey);
    const cover = Math.max(w / frame.width, h / frame.height);
    art.setScale(cover * BASKET_ART.artScale);
    container.add(art);

    // ---- the state ring, drawn above the body and hidden until it is needed -
    const ring = this.add.graphics().setVisible(false);
    container.add(ring);

    // ---- content: an emoji grid, or a bare numeral ------------------------
    // THE CONTENT BOX IS NOW DERIVED FROM THE ART, not from a rim height. The
    // artwork has a thick woven rim and sloped sides, so its usable interior is
    // smaller than the image bounds — these fractions keep glyphs inside the
    // weave rather than on the lip.
    const interior = basketInterior(w, h);
    const innerW = interior.w;
    const innerH = interior.h;
    // The interior's own centre, so a centred pile sits in the VISIBLE box rather
    // than in the whole card (which would put it too low, under the rim).
    const contentCy = interior.cy;
    const content = [];

    if (isNumeralRound(round)) {
      const size = CARDS.numeralMax;

      // THE NUMERAL GETS A PLATE TOO.
      //
      // It was the ONE piece of content left sitting bare on the basket's orange
      // weave, and dark slate on mid-orange is a marginal pairing at exactly the
      // size a child must read from across a desk. Every item card already has a
      // white sticker; leaving the numeral without one was also inconsistent —
      // the same basket looked like two different components.
      //
      // This reuses the ITEM_TILE texture that is already baked, so it costs one
      // Image and no new texture at all.
      const numeral = this.add
        .text(0, contentCy, String(basket.count), {
          fontSize: `${size}px`,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: CARDS.numeralColor,
        })
        .setOrigin(0.5);

      // A gentle breathe, so the numeral reads as live rather than printed.
      const baseScale = Math.min(1, innerH / (numeral.height * 1.2));

      // Sized from the numeral's own scaled box, so one- and two-digit numbers
      // both get a plate that fits them rather than a fixed slab.
      const plateW = numeral.width * baseScale * CARDS.numeralPlateScale;
      const plate = this.add
        .image(0, contentCy, ITEM_TILE_KEY)
        .setOrigin(0.5)
        .setScale(plateW / 128);

      container.add(plate);
      container.add(numeral);
      content.push(numeral);
      numeral.setScale(baseScale);
      this.tweens.add({
        targets: numeral,
        scaleX: baseScale * CARDS.numeralBreatheScale,
        scaleY: baseScale * CARDS.numeralBreatheScale,
        duration: CARDS.numeralBreatheMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    } else {
      // The size comes from the ROUND, not from this card — see roundEmojiSize.
      // Every basket therefore draws its items identically large.
      const size = emojiSize;

      const points = itemPositions(basket.count, innerW, innerH);
      basket.items.forEach((item, i) => {
        const gx = points[i].x;
        const gy = contentCy + points[i].y;

        // THE STICKER, behind the glyph. Every item gets one, at the SAME size
        // as the glyph, so a pile reads as N equal objects and stays countable
        // against the basket's busy orange weave. It is a plain Image of a
        // texture baked once, so this costs one draw call, not a Graphics redraw.
        //
        // Scaled explicitly, NOT setDisplaySize(): the entry tween below drives
        // `scale`, and setDisplaySize is just a scaleX/scaleY write, so the tween
        // would overwrite it and the tile would snap to its native bake size.
        const tileScale = itemTileScale(size);
        const tile = this.add
          .image(gx, gy, ITEM_TILE_KEY)
          .setOrigin(0.5)
          .setScale(tileScale);

        // THE GLYPH, as a reusable IMAGE — not a Text.
        //
        // A Text would allocate its own canvas and CanvasTexture per item (see
        // itemGlyphs.js), and one run draws ~96 of them. This is the same emoji,
        // rasterised once per category and shared by every card, Teddy's basket
        // and the reveal row. The clipping padding is baked into the texture, so
        // no per-item setPadding is needed either.
        const glyph = this.add
          .image(gx, gy, ensureGlyphTexture(this, round.category))
          .setOrigin(0.5)
          .setScale(glyphScale(size))
          .setAngle(item.rotation);
        container.add(tile);
        container.add(glyph);
        content.push(glyph);

        // Each glyph AND its sticker drop into place together, staggered. A short
        // 220ms pop is enough to read as "the basket was filled" without making
        // the child wait.
        //
        // The tile tweens to ITS OWN final scale, not to 1 — its "full size" is
        // `tileScale`, because the texture is baked large and displayed small.
        glyph.setAlpha(0).setScale(0.7);
        tile.setAlpha(0).setScale(tileScale * 0.7);
        this.tweens.add({
          targets: glyph,
          alpha: 1,
          scale: 1,
          delay: i * 40,
          duration: 220,
          ease: 'Back.easeOut',
        });
        this.tweens.add({
          targets: tile,
          alpha: 1,
          scale: tileScale,
          delay: i * 40,
          duration: 220,
          ease: 'Back.easeOut',
        });
      });
    }

    // ---- the tap target: the WHOLE card face ------------------------------
    const hit = this.add
      .rectangle(0, 0, w, h, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    container.add(hit);

    const card = {
      id: basket.id,
      container,
      ring,
      content,
      // The "show as objects" reveal. Lives on the SCENE (below the card), so it
      // is tracked here rather than parented to the card container.
      objectReveal: null,
      hit,
      width: w,
      height: h,
      baseX: cx,
      wrong: false,
      // The hint glow lives BEHIND the card face. sendToBack() in
      // startHintPulse() puts it there once it is first drawn, so a hidden
      // Graphics costs nothing while the hint is unused.
      hintGlow: this.add.graphics().setVisible(false),
      hintTweens: null,
    };
    container.addAt(card.hintGlow, 0);

    hit.on('pointerup', () => this.handleTap(card, round));
    return card;
  }

  findCard(id) {
    return this.cards.find((c) => c.id === id);
  }

  // Draws the state ring on one card face: 'wrong' red, 'correct' green,
  // 'hint' yellow. null clears it.
  setCardRing(card, state) {
    card.ring.clear();
    if (!state) {
      card.ring.setVisible(false);
      return;
    }
    if (state === 'correct') {
      // The ring sits just OUTSIDE the body, so it decorates rather than covers.
      card.ring.lineStyle(
        CARDS.correctRingWidth,
        CARDS.correctRingColor,
        1
      );
      card.ring.strokeRoundedRect(
        -card.width / 2 - 5,
        -card.height / 2 - 5,
        card.width + 10,
        card.height + 10,
        CARDS.radius + 5
      );
    } else if (state === 'wrong') {
      card.ring.lineStyle(CARDS.borderWidth + 2, CARDS.wrongBorderColor, 1);
      card.ring.strokeRoundedRect(
        -card.width / 2,
        -card.height / 2,
        card.width,
        card.height,
        CARDS.radius
      );
    } else if (state === 'hint') {
      // TWO rings, drawn here and animated by startHintPulse below. A single
      // static ring was easy to miss on a card that already has a lime fill.
      card.ring.lineStyle(CARDS.hintRingWidth, CARDS.hintRingColor, 1);
      card.ring.strokeRoundedRect(
        -card.width / 2 - 4,
        -card.height / 2 - 4,
        card.width + 8,
        card.height + 8,
        CARDS.radius + 4
      );
      card.ring.lineStyle(CARDS.hintRing2Width, CARDS.hintRing2Color, 1);
      const o = CARDS.hintRing2Offset;
      card.ring.strokeRoundedRect(
        -card.width / 2 - o,
        -card.height / 2 - o,
        card.width + o * 2,
        card.height + o * 2,
        CARDS.radius + o
      );
    }
    card.ring.setVisible(true);

    // The animation belongs to the 'hint' state only; any other state stops it so
    // a pulsing card can never be left behind after a tap.
    if (state === 'hint') this.startHintPulse(card);
    else this.stopHintPulse(card);
  }

  /**
   * A SUBTLE BREATH on the hinted card: a soft glow behind the face fading in and
   * out, and the two rings fading on their own periods so the pair never blinks
   * in unison (which reads as a fault light rather than a hint).
   *
   * It is deliberately a FADE, not a scale or a bounce: nothing about the card's
   * geometry moves, so it cannot be mistaken for the card reacting to a tap, and
   * it cannot disturb the child's aim on a card they are about to press.
   */
  startHintPulse(card) {
    this.stopHintPulse(card);

    // The glow: a rounded rect behind the card, tinted and faded on its own tween.
    const g = card.hintGlow;
    g.clear();
    const spread = CARDS.hintGlowSpreadPx;
    g.fillStyle(CARDS.hintGlowColor, CARDS.hintGlowAlphaMin);
    g.fillRoundedRect(
      -card.width / 2 - spread,
      -card.height / 2 - spread,
      card.width + spread * 2,
      card.height + spread * 2,
      CARDS.radius + spread
    );
    g.setVisible(true);
    card.container.sendToBack(g);

    // The rings are drawn as ONE Graphics object, so a second tween on the same
    // target would fight the first. Instead the ring fades out on hintPulseMs and
    // a SEPARATE, differently-timed tween on the glow runs at hintPulse2Ms — the
    // two periods never align, which is what stops the card blinking like a fault
    // light. `delay` is set to half the second period so the pair starts already
    // out of phase rather than briefly in sync on the first cycle.
    card.hintTweens = [
      this.tweens.add({
        targets: card.ring,
        alpha: { from: CARDS.hintAlphaMax, to: CARDS.hintAlphaMin },
        duration: CARDS.hintPulseMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      }),
      this.tweens.add({
        targets: g,
        alpha: { from: CARDS.hintGlowAlphaMax, to: CARDS.hintGlowAlphaMin },
        duration: CARDS.hintPulse2Ms,
        delay: CARDS.hintPulse2Ms / 2,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      }),
    ];
  }

  stopHintPulse(card) {
    if (card.hintTweens) {
      card.hintTweens.forEach((t) => t.remove());
      card.hintTweens = null;
    }
    if (card.ring) {
      this.tweens.killTweensOf(card.ring);
      card.ring.setAlpha(1);
    }
    if (card.hintGlow) {
      this.tweens.killTweensOf(card.hintGlow);
      card.hintGlow.setVisible(false);
      card.hintGlow.clear();
    }
  }

  shakeCard(card) {
    this.tweens.killTweensOf(card.container);
    card.container.setX(card.baseX);
    this.tweens.add({
      targets: card.container,
      x: card.baseX + CARDS.wrongShakePx,
      duration: CARDS.wrongShakeMs / 4,
      yoyo: true,
      repeat: 3,
      ease: 'Sine.easeInOut',
      onComplete: () => card.container.setX(card.baseX),
    });
  }

  // ---------------------------------------------------------------------------
  // HINT — one free nudge per round.
  // ---------------------------------------------------------------------------
  buildHint() {
    this.hint = this.createPillButton(this.scale.width / 2, HINT.y, HINT.objectLabel, {
      fontSize: HINT.fontSize,
      paddingX: HINT.paddingX,
      paddingY: HINT.paddingY,
      textColor: HINT.textColor,
      bgColor: HINT.bgColor,
      bgAlpha: HINT.bgAlpha,
      depth: HINT.depth,
    });
    this.hint.on('pointerup', () => this.useHint());
  }

  useHint() {
    if (this.hintUsed || this.phase !== 'playing') return;
    this.hintUsed = true;

    const round = this.round;
    if (isNumeralRound(round)) {
      // Reveal the amount as objects under each numeral. This is a scaffold, not
      // the answer: the child still has to compare two numbers themselves.
      this.hint.setText(HINT.numeralLabelShown);
      this.cards.forEach((card) => {
        const basket = round.baskets.find((b) => b.id === card.id);
        this.revealObjects(card, round, basket.count);
      });
    } else {
      // Ring the correct basket. No answer is spoken and the round is unchanged.
      this.hint.setText(HINT.objectLabelShown);
      const correct = this.findCard(round.correctId);
      if (correct) this.setCardRing(correct, 'hint');
    }

    // Dimmed, not removed: removing the button would shift the layout and read as
    // a glitch, while a dimmed one says "you already spent this".
    this.hint.container.setAlpha(HINT.usedAlpha);
  }

  /**
   * "Show as objects": turn a numeral card's number into a countable pile.
   *
   * DRAWN BELOW THE CARD, at a readable size — not inside it. The previous version
   * put 18px glyphs on top of the numeral, which covered the number it was meant
   * to explain and was too small to count.
   *
   * The pile lives on the SCENE, not in the card container, because it must sit
   * OUTSIDE the card's bounds. It is positioned from the card's world position so
   * it tracks the card wherever the layout puts it, and it is recorded on the card
   * so it can be torn down with it.
   */
  revealObjects(card, round, count) {
    if (card.objectReveal) {
      card.objectReveal.destroy(true);
      card.objectReveal = null;
    }

    const { objectHintSpacingPx: spacing, objectHintPerRow: perRow } = CARDS;
    const rows = Math.ceil(count / perRow);

    // The card's CENTRE in world space, plus its half-height and the gap.
    const cardCy = card.container.y;
    const rowCentreY = cardCy + CARDS.cardH / 2 + CARDS.objectHintGapPx;

    const group = this.add.container(card.container.x, rowCentreY).setDepth(CARDS.depth + 1);

    // A soft white plate so the glyphs read over whatever is behind them.
    const rowW = Math.min(perRow, count) * spacing;
    const rowH = rows * spacing;
    const plate = this.add.graphics();
    plate.fillStyle(CARDS.objectHintPlateColor, CARDS.objectHintPlateAlpha);
    plate.fillRoundedRect(
      -rowW / 2 - CARDS.objectHintPlatePadX,
      -rowH / 2 - CARDS.objectHintPlatePadY,
      rowW + CARDS.objectHintPlatePadX * 2,
      rowH + CARDS.objectHintPlatePadY * 2,
      CARDS.objectHintPlateRadius
    );
    group.add(plate);

    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const inRow = Math.min(perRow, count - row * perRow);
      const x = (col - (inRow - 1) / 2) * spacing;
      const y = (row - (rows - 1) / 2) * spacing;
      const px = Number.parseFloat(CARDS.objectHintEmojiSize);

      // The revealed row sits below the card, over the painted grass, so its
      // glyphs need the same sticker the basket piles get — the white plate is
      // behind the WHOLE row, but neighbouring glyphs still had nothing
      // separating them from each other.
      //
      // setScale, not setDisplaySize — see itemTileScale().
      const tileScale = itemTileScale(px);
      const tile = this.add
        .image(x, y, ITEM_TILE_KEY)
        .setOrigin(0.5)
        .setScale(tileScale);

      // A reusable Image, not a Text — see itemGlyphs.js. This row can be ten
      // glyphs at once, so it gained the most from dropping the per-item canvas.
      const glyph = this.add
        .image(x, y, ensureGlyphTexture(this, round.category))
        .setOrigin(0.5)
        .setScale(glyphScale(px));
      group.add(tile);
      group.add(glyph);

      // Drop in, staggered — consistent with how the piles fill elsewhere. The
      // tile lands on its own scale, not 1.
      glyph.setAlpha(0).setScale(0.7);
      tile.setAlpha(0).setScale(tileScale * 0.7);
      this.tweens.add({
        targets: glyph,
        alpha: 1,
        scale: 1,
        delay: i * 35,
        duration: 200,
        ease: 'Back.easeOut',
      });
      this.tweens.add({
        targets: tile,
        alpha: 1,
        scale: tileScale,
        delay: i * 35,
        duration: 200,
        ease: 'Back.easeOut',
      });
    }

    card.objectReveal = group;
  }

  resetHint() {
    this.hintUsed = false;
    const round = this.round;
    this.hint.setText(isNumeralRound(round) ? HINT.numeralLabel : HINT.objectLabel);
    this.hint.container.setAlpha(1);
  }

  // ---------------------------------------------------------------------------
  // ROUND FLOW
  // ---------------------------------------------------------------------------
  // `animateCards` — true on the FIRST round of a run (and on restart), false
  // when a transition is driving the entrance. The transition runs its OWN scale
  // tween on the same containers, so letting popCardsIn() also animate them would
  // mean two tweens fighting over `scale`.
  refreshRound({ animateCards = true } = {}) {
    const round = this.round;
    this.phase = 'playing';
    this.answered = false;
    this.hasErred = false;
    this.lockedUntil = 0;

    const numeral = isNumeralRound(round);
    this.roundText.setText(
      HUD.roundLineTemplate(this.roundIndex + 1, TOTAL_ROUNDS) +
        (numeral ? `  ${HUD.numeralsTag}` : '')
    );

    this.refreshDots();
    this.refreshBadge();
    this.startTeddyIdle();
    this.setBubblePrompt(round);
    this.refreshReference(round);
    this.buildCardsForRound(round, { animate: animateCards });
    this.resetHint();

    this.playSfx(SFX.tapKey, SFX.tapVolume);

    // SAY THE QUESTION. This is the only spoken line a child needs on arrival: the
    // bubble carries the noun in print, the clip carries the comparison word.
    // It also arms the speaking highlight, which is what makes "tap the bear to
    // hear that again" discoverable.
    this.voice.speakPrompt(round);
  }

  handleTap(card, round) {
    if (this.phase !== 'playing' || this.answered) return;
    // Cards are inert while a wrong answer's red border is still showing, so an
    // impatient tap-tap-tap cannot rack up three mistakes for one decision.
    if (this.lockedUntil && this.time.now < this.lockedUntil) return;

    if (card.id === round.correctId) {
      this.answered = true;
      this.phase = 'revealing';

      // A star per COMPLETED round (the original's rule); the streak only grows
      // when this round was solved on the first attempt.
      this.stars += 1;
      this.streak = this.hasErred ? 0 : this.streak + 1;
      this.peakStreak = Math.max(this.peakStreak, this.streak);

      this.setCardRing(card, 'correct');
      this.cards.forEach((other) => {
        if (other !== card) other.container.setAlpha(CARDS.dimAlpha);
      });
      this.refreshBadge();
      this.playSfx(SFX.correctKey, SFX.correctVolume);
      this.voice.speakResult(round);
      this.burstConfetti(CONFETTI.countCorrect);

      // NO "Next round" PANEL. The green card holds for `correctHoldMs` so the
      // child sees which basket was right, then the round transitions on its own.
      // A confirm step per round was a tap that carried no decision — seven-year
      // olds clicked through it without reading, and it doubled the length of a
      // run for no learning.
      this.time.delayedCall(CARDS.correctHoldMs, () => this.nextRound());
      return;
    }

    // Wrong: tally it, reset the streak, shake the card, let them try again. The
    // round is never lost and nothing is taken away.
    this.hasErred = true;
    this.mistakes += 1;
    this.streak = 0;

    this.setCardRing(card, 'wrong');
    this.shakeCard(card);
    this.shakeTeddy();
    this.setBubbleWrong();
    this.refreshBadge();
    this.playSfx(SFX.wrongKey, SFX.wrongVolume);
    this.lockedUntil = this.time.now + CARDS.wrongHoldMs;

    this.time.delayedCall(CARDS.wrongHoldMs, () => {
      if (this.phase !== 'playing') return;
      this.lockedUntil = 0;
      this.setCardRing(card, null);
      // Restore the hint ring the child had already asked for — on the CORRECT
      // card, which is where it was drawn, not on the card they just missed.
      if (this.hintUsed) {
        const correct = this.findCard(this.round.correctId);
        if (correct) this.setCardRing(correct, 'hint');
      }
      this.setBubblePrompt(this.round);
    });
  }

  // showSuccess() and its panel were REMOVED: a correct answer now transitions
  // straight into the next round (see handleTap), so there is no panel to clear.

  nextRound() {
    const next = this.roundIndex + 1;

    if (next >= TOTAL_ROUNDS) {
      this.finishRun();
      return;
    }

    this.transitionToRound(next);
  }

  /**
   * Move to `next` in two timed phases:
   *
   *   1. the OLD round FADES AND DROPS — the prompt and every basket sink a little
   *      and go transparent, so the child sees the previous question leave;
   *   2. a short BEAT of clear screen;
   *   3. the NEW round RISES IN.
   *
   * Without this the swap was instantaneous: every basket and the sentence
   * replaced themselves in place on the same frame, which read as a glitch
   * rather than as a new question.
   *
   * `phase` is set to 'transition' for the duration, which is what makes the
   * cards inert — a tap mid-fade cannot score against a basket that is leaving.
   */
  transitionToRound(next) {
    this.phase = 'transition';
    this.answered = true;
    this.lockedUntil = 0;

    const outgoing = this.trackedForTransition();
    if (outgoing.length === 0) {
      this.commitRound(next);
      return;
    }

    this.tweens.add({
      targets: outgoing,
      alpha: 0,
      y: `+=${TEDDY.transitionOutDropPx}`,
      duration: TEDDY.transitionOutMs,
      ease: 'Quad.easeIn',
      onComplete: () => {
        // A timer, not a tween: nothing animates during the gap, which is exactly
        // what makes it read as a beat between two events rather than a cross-fade.
        this.time.delayedCall(TEDDY.transitionGapMs, () => this.commitRound(next));
      },
    });
  }

  // The objects that belong to the ROUND rather than the frame: the prompt, the
  // reference basket and the answer cards. Teddy and his halo are deliberately
  // excluded — he is the character asking, and he should stay put while the
  // question under him changes.
  trackedForTransition() {
    return [
      this.bubbleImage,
      this.wrongText,
      this.refContainer,
      ...this.cards.map((card) => card.container),
    ].filter(Boolean);
  }

  // Build the incoming round, then rise it in.
  commitRound(next) {
    const prevCategoryKey = this.round.category.key;
    this.roundIndex = next;
    this.round = buildRound(next, prevCategoryKey, this.plan[next]);

    // refreshRound() resets the phase to 'playing' and rebuilds every surface at
    // its resting position; the rise-in is applied on top of that. The cards'
    // pop-in is suppressed because THIS function animates their scale itself.
    this.refreshRound({ animateCards: false });

    const incoming = this.trackedForTransition();
    const rise = TEDDY.transitionInRisePx;

    incoming.forEach((obj) => {
      this.tweens.killTweensOf(obj);
      obj.setAlpha(0);
      obj.y += rise;
    });

    this.tweens.add({
      targets: incoming,
      alpha: 1,
      y: `-=${rise}`,
      duration: TEDDY.transitionInMs,
      ease: 'Cubic.easeOut',
    });

    // popCardsIn() scales the cards, and the rise tween touches alpha and y on
    // the SAME containers. Both can run, but the scale tween must not kill the
    // rise, so it is started here with the rise's own delay.
    this.cards.forEach((card, i) => {
      card.container.setScale(0.86);
      this.tweens.add({
        targets: card.container,
        scale: 1,
        duration: 280,
        delay: TEDDY.transitionInMs * 0.25 + i * 50,
        ease: 'Back.easeOut',
      });
    });
  }

  restartRun() {
    this.clearOverlays();
    this.scene.restart();
  }

  finishRun() {
    this.phase = 'complete';
    this.roundText.setText(HUD.roundLineTemplate(TOTAL_ROUNDS, TOTAL_ROUNDS));
    this.dots.forEach((dot) => {
      this.tweens.killTweensOf(dot);
      dot.setScale(1).setFillStyle(HUD.dotDoneColor, 1);
    });

    // Emitted once, here: Game.jsx turns it into logPlaySession. `game` there
    // must equal the registry's progressKey ('game2'). `mistakes` is the
    // wrong-count the server stores.
    // The run is over: nothing should still be talking, and the highlight must not
    // be left pulsing behind a scene that is about to hide Teddy.
    this.voice.stop();

    this.game.events.emit('compareqty-complete', {
      stars: this.stars,
      totalRounds: TOTAL_ROUNDS,
      peakStreak: this.peakStreak,
      mistakes: this.mistakes,
      elapsedSeconds: Math.round((this.time.now - this.startTime) / 1000),
    });

    this.burstConfetti(CONFETTI.countComplete);
    this.time.delayedCall(500, () => this.showCompleteScreen());
  }

  // ---------------------------------------------------------------------------
  // COMPLETION SCREEN — the results card takes over the play area.
  // ---------------------------------------------------------------------------
  showCompleteScreen() {
    if (this.completePanel) return;

    // Nothing may keep talking over the results card, and the speaking highlight
    // must be off before Teddy is hidden or it would resume mid-pulse on a replay.
    this.voice.stop();

    // The play surfaces are HIDDEN rather than destroyed: scene.restart() is what
    // rebuilds them for Play again, and a hidden object costs nothing while the
    // card is up. The hint button is hidden too, or it would swallow taps aimed
    // at the buttons underneath it.
    [
      this.teddy,
      this.teddyHalo,
      this.teddyHaloOuter,
      // The speaking rings rest at alpha 0, but the replay target must not still
      // be tappable behind the results card.
      this.speakHalo,
      this.speakHaloOuter,
      this.teddyHit,
      this.teddyBadge,
      this.bubbleBg,
      this.bubbleImage,
      this.refContainer,
    ]
      .filter(Boolean)
      .forEach((obj) => obj.setVisible(false));
    if (this.wrongText) this.wrongText.setVisible(false);
    this.hint.container.setVisible(false);
    this.cards.forEach((card) => card.container.setVisible(false));

    const panel = this.add.container(this.scale.width / 2, COMPLETE.panelY);

    const bg = this.add.graphics();
    bg.fillStyle(COMPLETE.panelColor, COMPLETE.panelAlpha);
    bg.fillRoundedRect(
      -COMPLETE.panelW / 2,
      -COMPLETE.panelH / 2,
      COMPLETE.panelW,
      COMPLETE.panelH,
      COMPLETE.panelRadius
    );
    panel.add(bg);

    panel.add(
      this.add
        .text(0, COMPLETE.emojiY, COMPLETE.emoji, { fontSize: COMPLETE.emojiSize })
        .setOrigin(0.5)
    );

    panel.add(
      this.add
        .text(0, COMPLETE.titleY, COMPLETE.title, {
          fontSize: COMPLETE.titleSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: COMPLETE.titleColor,
          align: 'center',
          wordWrap: { width: COMPLETE.panelW - 60 },
        })
        .setOrigin(0.5)
    );

    panel.add(
      this.add
        .text(0, COMPLETE.subtitleY, COMPLETE.subtitleTemplate(this.stars, TOTAL_ROUNDS), {
          fontSize: COMPLETE.subtitleSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: COMPLETE.subtitleColor,
        })
        .setOrigin(0.5)
    );

    // The star meter, in the dark-on-white style.
    const meterLeft = -COMPLETE.meterW / 2;
    const track = this.add.graphics();
    track.fillStyle(COMPLETE.meterTrackColor, 1);
    track.fillRoundedRect(
      meterLeft,
      COMPLETE.meterY - COMPLETE.meterH / 2,
      COMPLETE.meterW,
      COMPLETE.meterH,
      COMPLETE.meterRadius
    );
    panel.add(track);

    const fillW = COMPLETE.meterW * Math.min(1, Math.max(0, this.stars / TOTAL_ROUNDS));
    if (fillW > 0) {
      const fill = this.add.graphics();
      fill.fillStyle(COMPLETE.meterFillColor, 1);
      fill.fillRoundedRect(
        meterLeft,
        COMPLETE.meterY - COMPLETE.meterH / 2,
        fillW,
        COMPLETE.meterH,
        Math.min(COMPLETE.meterRadius, fillW / 2)
      );
      panel.add(fill);
    }

    panel.add(
      this.add
        .text(COMPLETE.meterW / 2 + 18, COMPLETE.meterY, `${this.stars}/${TOTAL_ROUNDS}`, {
          fontSize: COMPLETE.meterTextSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: COMPLETE.meterTextColor,
        })
        .setOrigin(0, 0.5)
    );

    // The wrong-count note — the same "Perfect run!" / "N wrong tries" line the
    // other games show, so the run reports its own accuracy.
    panel.add(
      this.add
        .text(
          0,
          COMPLETE.noteY,
          this.mistakes === 0 ? COMPLETE.notePerfect : COMPLETE.noteTemplate(this.mistakes),
          {
            fontSize: COMPLETE.noteSize,
            fontFamily: FONT,
            fontStyle: 'bold',
            color: COMPLETE.noteColor,
          }
        )
        .setOrigin(0.5)
    );

    const buttonStyle = {
      fontSize: COMPLETE.buttonFontSize,
      paddingX: COMPLETE.buttonPaddingX,
      paddingY: COMPLETE.buttonPaddingY,
      textColor: COMPLETE.buttonText,
      shadowDrop: COMPLETE.buttonShadowDrop,
      shadowAlpha: COMPLETE.buttonShadowAlpha,
    };

    this.buildGoalButton(
      panel,
      -COMPLETE.buttonOffsetX,
      COMPLETE.buttonGapY,
      COMPLETE.replayLabel,
      COMPLETE.replayTop,
      COMPLETE.replayBottom,
      // Deferred a tick so the button's own pointerup finishes unwinding before
      // the restart destroys the object holding the handler.
      () => this.time.delayedCall(0, () => this.restartRun()),
      buttonStyle
    );

    this.buildGoalButton(
      panel,
      COMPLETE.buttonOffsetX,
      COMPLETE.buttonGapY,
      COMPLETE.homeLabel,
      COMPLETE.homeTop,
      COMPLETE.homeBottom,
      () => this.requestHome(),
      buttonStyle
    );

    panel.setScale(COMPLETE.popFromScale).setAlpha(0);
    this.tweens.add({
      targets: panel,
      scale: 1,
      alpha: 1,
      duration: COMPLETE.popMs,
      ease: COMPLETE.popEase,
    });

    this.completePanel = this.add.container(0, 0, [panel]).setDepth(COMPLETE.depth);
  }

  clearOverlays() {
    // Immediate, not animated: this runs on the way into scene.restart(), where
    // a tween would be cancelled mid-flight by the rebuild anyway.
    //
    // The prompt texture is NOT released here: the shutdown handler does that,
    // and removing it here while the live Image still references it would blank
    // a frame during the restart. destroy(true) on the Image handles it.
    this.completePanel?.destroy(true);
    this.completePanel = null;
  }

  requestHome() {
    this.voice?.stop();
    // Game.jsx subscribes to this and pushes '/'. Announced on the GAME's
    // emitter, not the scene's, because the listener lives outside the canvas.
    this.game.events.emit('compareqty-home');
  }

  // ---------------------------------------------------------------------------
  // SMALL HELPERS
  // ---------------------------------------------------------------------------
  playSfx(key, volume) {
    if (this.sound.mute || !this.cache.audio.exists(key)) return;
    this.sound.play(key, { volume });
  }

  /**
   * A gradient "goal" button — the Next round / Play again / Back home family.
   *
   * createPillButton paints a single flat colour by design, so a two-stop
   * gradient pill is built here instead.
   */
  buildGoalButton(parent, x, y, label, topColor, bottomColor, onTap, style) {
    const { fontSize, paddingX, paddingY, textColor, shadowDrop, shadowAlpha } = style;

    const container = this.add.container(x, y);

    const probe = this.add
      .text(0, 0, label, { fontSize, fontFamily: FONT, fontStyle: 'bold' })
      .setVisible(false);
    const w = probe.width + paddingX * 2;
    const h = probe.height + paddingY * 2;
    probe.destroy();

    const g = this.add.graphics();
    g.fillStyle(0x000000, shadowAlpha);
    g.fillRoundedRect(-w / 2, -h / 2 + shadowDrop, w, h, h / 2);
    g.fillGradientStyle(topColor, topColor, bottomColor, bottomColor, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);

    const text = this.add
      .text(0, 0, label, { fontSize, fontFamily: FONT, fontStyle: 'bold', color: textColor })
      .setOrigin(0.5);

    container.add([g, text]);
    container.setSize(w, h + shadowDrop);
    container.setInteractive({ useHandCursor: true });

    container.on('pointerup', () => {
      container.setScale(1);
      onTap();
    });
    container.on('pointerdown', () => container.setScale(0.96));
    container.on('pointerout', () => container.setScale(1));

    parent.add(container);
    return container;
  }

  // ---------------------------------------------------------------------------
  // CONFETTI — a short burst from the shared baked piece textures. Cheap for old
  // school tablets.
  // ---------------------------------------------------------------------------
  burstConfetti(count) {
    const dotKey = makeConfettiTexture(this);
    const squareKey = makeConfettiSquareTexture(this);
    const { width: W, height: H } = this.scale;
    const spawnY = H * CONFETTI.spawnYAboveMul;

    for (let i = 0; i < count; i += 1) {
      const fromX = Phaser.Math.Between(
        W * CONFETTI.spawnXMinFrac,
        W * CONFETTI.spawnXMaxFrac
      );
      const fromY = spawnY - Phaser.Math.Between(0, CONFETTI.spawnYSpreadPx);

      const piece = this.add
        .image(fromX, fromY, i % 2 === 0 ? dotKey : squareKey)
        .setDepth(CONFETTI.depth)
        .setTint(Phaser.Utils.Array.GetRandom(CONFETTI.colors))
        .setScale(Phaser.Math.FloatBetween(CONFETTI.sizeMin, CONFETTI.sizeMax) / 8);

      this.tweens.add({
        targets: piece,
        y: H + 60,
        x: fromX + Phaser.Math.Between(-CONFETTI.driftMaxPx, CONFETTI.driftMaxPx),
        angle: Phaser.Math.Between(-CONFETTI.spinMaxDeg, CONFETTI.spinMaxDeg),
        alpha: { from: 1, to: 0.6 },
        duration: Phaser.Math.Between(CONFETTI.fallMinMs, CONFETTI.fallMaxMs),
        ease: 'Quad.easeIn',
        onComplete: () => piece.destroy(),
      });
    }
  }
}

