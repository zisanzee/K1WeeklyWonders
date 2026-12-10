// GameScene.js
// Count & Win! (Harvest Challenge) — the one and only scene.
//
// Farmer Finn names a number; the orchard is scattered with more pieces than that
// number; the child fills the basket to match and taps Check. Ten rounds, one per
// target 1..10.
//
// THE INTERACTION IS DRAG AND DROP, with a tap as a fallback:
//
//   drag an orchard piece into the basket  -> it lands in the basket
//   drag a basket piece back to the orchard -> it lands in the orchard
//   release anywhere else                   -> it flies home, nothing changes
//   tap a piece instead of dragging         -> it moves to the other panel
//
// The drag is a COPY drag: the piece the child grabbed stays on the board (dimmed)
// while a lifted CLONE follows the finger. That one decision removes every way
// the gesture can go wrong — release somewhere invalid, abandon mid-drag, drop on
// the wrong panel — because the data is only changed once a valid panel was
// actually under the finger. The clone is also bigger and on the top depth, so it
// is never hidden under the hand dragging it.
//
// The tap fallback exists because a four-year-old who presses and releases
// without travelling has not failed at anything: below DROP.dragThresholdPx the
// gesture stays a tap and still does the obvious thing.
//
// NO SPEECH SYNTHESIS. The React version spoke every sentence; TTS is never used
// in these Phaser games, so the same sentences are PRINTED — the question in the
// bubble, the instruction on the card, the correction in the toast, the result on
// the success card. Only the running basket COUNT stays audio, because hearing
// "three" as the third piece lands is the counting scaffold (see voice.js).
//
// Everything visual comes from ./tuning.js — there are no inline magic numbers
// below. Reading order, top to bottom on the shared 720x1080 canvas:
//
//   HUD       star pill (left) · round readout + dots (centre) · mute (right)
//   farmer    Farmer Finn on his spotlight, and his speech bubble
//   card      the target + its tally | the instruction sentence
//   orchard   the loose pieces
//   basket    the pieces collected so far
//   feedback  the correction toast
//   check     "Check my basket!"
import * as Phaser from 'phaser';
import BaseScene from '@/phaser/BaseScene';
import { ensureBgMusic, addMuteButton } from '@/phaser/common/audioState';
import {
  makeConfettiSquareTexture,
  makeConfettiTexture,
} from '@/phaser/common/sceneAssets';
import {
  BASKET,
  ORCHARD,
  TOTAL_ROUNDS,
  completionTitle,
  countAt,
  farmerPromptParts,
  feedbackFor,
  generateRound,
  generateRoundPlan,
  moveItem,
  starsTemplate,
  successEmoji,
  successHeadline,
  successLine,
  targetLabel,
} from '@/games/count-and-win/levels';
import { createCountVoice } from '@/games/count-and-win/voice';
import {
  BACKGROUND_COLOR,
  CHECK,
  COMPLETE,
  CONFETTI,
  DECOR,
  DROP,
  FEEDBACK,
  HERO,
  HUD,
  ITEM,
  PANEL,
  SFX,
  SKY,
  SUCCESS,
} from '@/games/count-and-win/tuning';

const FONT = 'Fredoka, sans-serif';

// The shared column: the card and both panels are inset to these rails, which is
// what makes the page read as one column instead of three differently-inset
// blocks.
const COL_W = PANEL.right - PANEL.left;
const COL_CX = PANEL.left + COL_W / 2;

// FIVE PIECES TO A ROW — a deliberate cap, not a derived maximum.
//
// The tiles are 112 wide on a 122 pitch, so five across is 600px inside the 636px
// of usable width. More would fit mathematically; five is what the design asks
// for, because bigger pieces with fewer per line is what makes them grabbable.
// levels.test.js pins this against the tuning values, so widening a tile past the
// available width is caught there rather than found as an overflow on a tablet.
const ITEMS_PER_ROW = 5;

// Canvas clear colour for Game.jsx, so the single frame before the sky is painted
// is not a bare canvas.
export { BACKGROUND_COLOR };

export default class GameScene extends BaseScene {
  constructor(config = {}) {
    super('GameScene');
    // The name only dresses the completion card. Captured here because a scene has
    // no React context; scene.restart() reuses this same instance, so the value
    // survives a replay.
    this.playerName = config.playerName || 'Farmer';
  }

  create() {
    // scene.restart() re-runs create() on the SAME instance, so every piece of run
    // state is re-initialised here rather than in the constructor — otherwise
    // "Play again" would inherit the first run's round and stars.
    this.plan = generateRoundPlan();
    this.roundIndex = 0;
    this.round = generateRound(0, null, this.plan[0].target, this.plan[0].format);
    this.stars = 0;
    this.streak = 0;
    this.peakStreak = 0;
    this.mistakes = 0;
    this.hasErred = false;
    this.phase = 'playing';
    this.startTime = this.time.now;
    this.completePanel = null;
    this.successPanel = null;
    this.feedbackTimer = null;

    // Drag state. `dragSession` is the in-flight clone ({ id, clone, from }) or
    // null; `dropTarget` is whichever panel the finger is currently over.
    this.dragSession = null;
    this.dropTarget = null;
    // Set for a moment after a drag resolves, so the pointerup Phaser dispatches
    // to everything under the finger cannot ALSO be read as a tap.
    this.pointerLockUntil = 0;

    // A press must travel this far before Phaser calls it a drag; below the
    // threshold the gesture remains a TAP, so both inputs work from one hit rect.
    this.input.dragDistanceThreshold = DROP.dragThresholdPx;

    // Live objects, rebuilt per round. At most fourteen pieces, so destroying and
    // rebuilding them is cheap and removes any chance of a stale location.
    this.itemViews = {};

    this.buildBackdrop();
    this.buildHud();
    this.buildHero();
    this.buildPanels();
    this.buildFeedback();
    this.buildCheckButton();

    // The voice player reports when a sentence starts and finishes, which is what
    // drives the talking highlight behind the farmer. It is edge-triggered, so this
    // fires once per sentence rather than once per clip.
    this.voice = createCountVoice(this, {
      onSpeakingChange: (speaking) => this.setSpeaking(speaking),
    });
    ensureBgMusic(this, SFX.bgMusicVolume);

    this.refreshRound();

    // A count must not keep talking after the player has tapped Home, or after a
    // restart mid-sentence. This tears down only the SCENE's own state — the
    // 'countwin-home' listener belongs to Game.jsx and must survive a restart, or
    // the Home button would be dead for every replay.
    this.events.once('shutdown', () => {
      this.voice?.stop();
      // The highlight's looping tween would otherwise keep running against a destroyed
      // scene on the way out.
      this.setSpeaking(false);
      this.feedbackTimer?.remove(false);
    });
  }

  // ---------------------------------------------------------------------------
  // BACKDROP — the painted meadow, COVER-fitted.
  //
  // The image is scaled by max(W/artW, H/artH), so it fills the canvas completely
  // and crops whatever overflows at the long edges. That keeps the painting's
  // full vertical composition (sky above, meadow below) instead of letterboxing
  // it, which is what a plain FIT would do on a 2:3 canvas.
  //
  // A missing texture falls back to the old painted gradient rather than leaving a
  // bare canvas — a failed image download must not make the game look broken.
  // ---------------------------------------------------------------------------
  buildBackdrop() {
    const { width: W, height: H } = this.scale;

    if (this.textures.exists(SKY.imageKey)) {
      const source = this.textures.get(SKY.imageKey).source[0];
      const cover = Math.max(W / source.width, H / source.height);
      this.add
        .image(W / 2, H / 2, SKY.imageKey)
        .setScale(cover)
        .setDepth(-30);

      // A whisper of dark over the whole painting, so white HUD text and the white
      // cards keep their contrast against a pale pastel meadow.
      this.add
        .rectangle(W / 2, H / 2, W, H, SKY.scrimColor, SKY.scrimAlpha)
        .setDepth(-29);
    } else {
      const midY = H * SKY.fallbackMidStop;
      const sky = this.add.graphics().setDepth(-30);
      sky.fillGradientStyle(
        SKY.fallbackTop,
        SKY.fallbackTop,
        SKY.fallbackMid,
        SKY.fallbackMid,
        1
      );
      sky.fillRect(0, 0, W, midY);
      sky.fillGradientStyle(
        SKY.fallbackMid,
        SKY.fallbackMid,
        SKY.fallbackBottom,
        SKY.fallbackBottom,
        1
      );
      sky.fillRect(0, midY, W, H - midY);
    }

    DECOR.clouds.forEach((cfg) => {
      const cloud = this.add
        .text(W * cfg.xFrac, H * cfg.yFrac, '\u2601\uFE0F', { fontSize: cfg.size })
        .setOrigin(0.5)
        .setAlpha(0.9)
        .setDepth(DECOR.depth);
      this.tweens.add({
        targets: cloud,
        x: cloud.x + cfg.driftPx,
        duration: cfg.driftMs / 2,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    });

    // NO SPARKLES AND NO GRASS BAND. The meadow painting carries its own scenery,
    // and adding emoji over a hand-painted background reads as stickers on a
    // picture. `DECOR` therefore holds the clouds only — the scene must not read a
    // key `DECOR` does not export, because a missing array here throws during
    // create() and leaves the game stuck on the loading screen.
  }

  // ---------------------------------------------------------------------------
  // HUD — the star pill, the round readout, the progress dots and mute.
  //
  // THERE IS NO HOME BUTTON AND NO TITLE. Home lives OUTSIDE the canvas in
  // GamePage.jsx, so a second one here was a duplicate that also ate the left of
  // the row; the title restated the game the child had just tapped.
  // ---------------------------------------------------------------------------
  buildHud() {
    addMuteButton(this, HUD.muteX, HUD.y, { anchor: 'center', depth: HUD.depth });

    this.buildStarPill();

    this.roundText = this.add
      .text(HUD.readoutX, HUD.y, '', {
        fontSize: HUD.roundSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HUD.roundColor,
      })
      .setOrigin(0.5)
      .setDepth(HUD.depth)
      .setShadow(0, HUD.roundShadowOffsetY, HUD.roundShadowColor, HUD.roundShadowBlur);

    this.buildDots();
  }

  /**
   * The star pill: "⭐ 3/10".
   *
   * The label is seeded with the WIDEST value the run can reach ("10/10") before
   * the pill is measured. Measuring an empty string sized the pill for nothing, and
   * seeding with "0/10" left the final "10/10" spilling past its right edge.
   */
  buildStarPill() {
    const emoji = this.add
      .text(0, 0, HUD.starEmoji, { fontSize: HUD.starEmojiSize })
      .setOrigin(0.5);

    this.starText = this.add
      .text(0, 0, `${TOTAL_ROUNDS}/${TOTAL_ROUNDS}`, {
        fontSize: HUD.starTextSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HUD.starTextColor,
      })
      .setOrigin(0, 0.5);

    const innerH = Math.max(emoji.height, this.starText.height);
    const pillW =
      HUD.starPadX * 2 + emoji.width + HUD.starEmojiGap + this.starText.width;
    const pillH = innerH + HUD.starPadY * 2;

    const shadow = this.add.graphics();
    shadow.fillStyle(0x000000, HUD.starShadowAlpha);
    shadow.fillRoundedRect(
      -pillW / 2,
      -pillH / 2 + HUD.starShadowDrop,
      pillW,
      pillH,
      HUD.starRadius
    );

    const bg = this.add.graphics();
    bg.fillStyle(HUD.starFill, HUD.starFillAlpha);
    bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, HUD.starRadius);

    emoji.setPosition(-pillW / 2 + HUD.starPadX + emoji.width / 2, 0);
    this.starText.setPosition(emoji.x + emoji.width / 2 + HUD.starEmojiGap, 0);

    this.starChip = this.add
      .container(HUD.starX, HUD.y, [shadow, bg, emoji, this.starText])
      .setDepth(HUD.depth);
  }

  buildDots() {
    // Measure the whole row so it centres exactly: a fixed left x drifts as soon
    // as a dot count or gap changes.
    const rowW = (TOTAL_ROUNDS - 1) * HUD.dotGapPx;
    let x = HUD.readoutX - rowW / 2;
    const y = HUD.y + HUD.dotsYOffset;

    this.dots = [];
    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      this.dots.push(
        this.add.circle(x, y, HUD.dotRadius, HUD.dotDoneColor).setDepth(HUD.depth)
      );
      x += HUD.dotGapPx;
    }
  }

  refreshDots() {
    this.dots.forEach((dot, i) => {
      this.tweens.killTweensOf(dot);
      dot.setScale(1);

      if (i < this.roundIndex) {
        dot.setFillStyle(HUD.dotDoneColor, 1).setAlpha(1);
      } else if (i === this.roundIndex) {
        dot.setFillStyle(HUD.dotCurrentColor, 1).setAlpha(1);
        this.tweens.add({
          targets: dot,
          scale: HUD.dotPulseScale,
          duration: HUD.dotPulseMs / 2,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      } else {
        dot.setFillStyle(HUD.dotUpcomingColor, 1).setAlpha(HUD.dotUpcomingAlpha);
      }
    });
  }

  refreshStars() {
    this.starText.setText(`${this.stars}/${TOTAL_ROUNDS}`);
  }

  requestHome() {
    this.voice?.stop();
    this.game.events.emit('countwin-home');
  }

  // ---------------------------------------------------------------------------
  // HERO — ONE card holding the farmer, the number and the single prompt.
  //
  // This replaced a speech bubble AND a separate target card, which printed the
  // same sentence one above the other. Reading order inside the card:
  //
  //   upper row    farmer on a spotlight (left)  |  number + its tally (right)
  //   prompt band  "Farmer Finn needs 3 apples"  (one sentence, full width)
  //
  // The static parts are built once; everything that changes per round lives in
  // `heroParts`, so a round change is one removeAll() and never leaves a stale
  // dot or a stale number behind.
  // ---------------------------------------------------------------------------
  buildHero() {
    // The card itself: shadow, body and a soft top sheen so it reads as a raised
    // surface rather than a flat rectangle.
    const shadow = this.add.graphics().setDepth(HERO.depth - 1);
    shadow.fillStyle(0x0b1e33, HERO.shadowAlpha);
    shadow.fillRoundedRect(
      PANEL.left,
      HERO.y - HERO.h / 2 + HERO.shadowDrop,
      COL_W,
      HERO.h,
      HERO.radius
    );

    const bg = this.add.graphics().setDepth(HERO.depth);
    bg.fillStyle(HERO.fill, HERO.fillAlpha);
    bg.fillRoundedRect(PANEL.left, HERO.y - HERO.h / 2, COL_W, HERO.h, HERO.radius);
    bg.fillStyle(HERO.sheenColor, HERO.sheenAlpha);
    bg.fillRoundedRect(
      PANEL.left,
      HERO.y - HERO.h / 2,
      COL_W,
      HERO.sheenH,
      { tl: HERO.radius, tr: HERO.radius, bl: 0, br: 0 }
    );

    // The hairline between the two halves, which is what makes them read as a
    // pair rather than as two things that happen to be near each other.
    const divider = this.add.graphics().setDepth(HERO.depth + 1);
    divider.fillStyle(HERO.dividerColor, 1);
    divider.fillRect(
      HERO.dividerX,
      HERO.upperTop + HERO.dividerInsetY,
      HERO.dividerW,
      HERO.upperH - HERO.dividerInsetY * 2
    );

    // THE FARMER: painted art on a spotlight.
    //
    // His display HEIGHT is tuned and his width follows the art's own aspect, so he
    // is never squashed. THE SCALE IS COMPUTED FROM THE ART and stored, because
    // every idle tween writes scaleX/scaleY — a tween that set a bare `scale: 1.04`
    // would replace this scale and snap him to his native 450px on the first frame.
    const farmerH = HERO.farmerHeight;
    this.farmerBaseScale = 1;

    if (this.textures.exists(HERO.farmerImageKey)) {
      const source = this.textures.get(HERO.farmerImageKey).source[0];
      this.farmerBaseScale = farmerH / source.height;

      // The halo is sized from the DRAWN box, not a fixed radius, so it stays
      // proportional if the art is ever replaced. Two concentric discs give the
      // light a soft edge rather than a hard rim.
      const drawnW = source.width * this.farmerBaseScale;
      const haloR = (drawnW * HERO.farmerHaloWScale) / 2;

      this.add
        .circle(
          HERO.farmerCx,
          HERO.farmerCy,
          haloR * HERO.farmerHaloOuterScale,
          HERO.farmerHaloColor,
          HERO.farmerHaloOuterAlpha
        )
        .setDepth(HERO.depth - 1);
      this.add
        .circle(
          HERO.farmerCx,
          HERO.farmerCy,
          haloR,
          HERO.farmerHaloColor,
          HERO.farmerHaloAlpha
        )
        .setDepth(HERO.depth - 1);

      this.farmer = this.add
        .image(HERO.farmerCx, HERO.farmerCy, HERO.farmerImageKey)
        .setOrigin(0.5)
        .setScale(this.farmerBaseScale)
        .setDepth(HERO.depth + 2);

      this.buildSpeakingHighlight(haloR);
    } else {
      // The art failed to load. An emoji keeps the character present rather than
      // leaving an empty hole in the card.
      this.farmer = this.add
        .text(HERO.farmerCx, HERO.farmerCy, '\uD83D\uDC68\u200D\uD83C\uDF3E', {
          fontSize: '64px',
        })
        .setOrigin(0.5)
        .setDepth(HERO.depth + 2)
        .setPadding(0, 10, 0, 10);
    }

    this.startFarmerIdle();
    this.buildFarmerTapTarget();

    // The 🔥 streak badge, anchored to the TOP-RIGHT CORNER of the farmer's box —
    // not on his face, which is where an offset from his centre landed.
    this.streakBadgeBg = this.add.graphics();
    this.streakBadgeText = this.add
      .text(0, 0, '', {
        fontSize: HERO.streakBadgeSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HERO.streakBadgeText,
      })
      .setOrigin(0.5);

    this.streakBadge = this.add
      .container(
        HERO.farmerCx + HERO.streakBadgeOffsetX,
        HERO.farmerCy + HERO.streakBadgeOffsetY,
        [this.streakBadgeBg, this.streakBadgeText]
      )
      .setDepth(HERO.depth + 3)
      .setVisible(false);

    // The prompt band. Its fill is redrawn per state (normal / "fix the count"),
    // so it is a Graphics rather than a baked rect.
    this.promptBand = this.add.graphics().setDepth(HERO.depth + 1);
    // THE PROMPT IS THREE PIECES, not one string.
    //
    // It has to be: the AMOUNT is drawn larger, in its own colour, with an outline,
    // so it is the thing the eye lands on — and a single Text object cannot mix
    // sizes or styles. All three sit in `promptParts` and are rebuilt per round
    // (see setPrompt), because their widths decide the centring.
    this.promptParts = this.add.container(0, 0).setDepth(HERO.depth + 2);

    // TAP THE PROMPT TO HEAR IT AGAIN.
    //
    // The most common thing a child does when they did not catch a spoken question
    // is tap it. The target is the WHOLE band, not the words, because a
    // four-year-old aims at the panel rather than at a line of text — and it sits
    // under the prompt parts (below their depth) so it never blocks anything else.
    const replay = this.add
      .rectangle(
        this.scale.width / 2,
        (HERO.promptTop + HERO.promptBottom) / 2,
        COL_W - HERO.promptInsetX * 2,
        HERO.promptBottom - HERO.promptTop,
        0x000000,
        0
      )
      .setDepth(HERO.depth)
      .setInteractive({ useHandCursor: true });

    replay.on('pointerup', () => {
      if (this.phase !== 'playing') return;
      this.voice?.speakPrompt(this.round);
    });

    // Everything else that changes per round lives here: the number and its tally.
    this.heroParts = this.add.container(0, 0).setDepth(HERO.depth + 2);
  }

  /**
   * The idle — one object, three overlapping distortions.
   *
   * Each layer runs on its OWN period so the loops never line up and he never
   * looks like he is ticking through a canned cycle. All of it is transform-only,
   * so nothing can detach.
   */
  startFarmerIdle() {
    this.tweens.killTweensOf(this.farmer);
    this.farmer
      .setAngle(0)
      .setScale(this.farmerBaseScale)
      .setY(HERO.farmerCy);

    this.tweens.add({
      targets: this.farmer,
      y: HERO.farmerCy - HERO.farmerBobPx,
      duration: HERO.farmerBobMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.tweens.add({
      targets: this.farmer,
      angle: HERO.farmerTiltDeg,
      duration: HERO.farmerTiltMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // THE BREATHE MULTIPLIES THE BASE SCALE. Writing a bare `scale: 1.04` here
    // would replace the art's fitted scale and snap it to its native size, which
    // looks exactly like the height setting being ignored.
    this.tweens.add({
      targets: this.farmer,
      scale: this.farmerBaseScale * HERO.farmerBreatheScale,
      duration: HERO.farmerBreatheMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /**
   * THE SPEAKING HIGHLIGHT — a warm, pulsing glow behind the farmer while the prompt
   * audio is playing.
   *
   * REBUILT after a screenshot showed the first attempt failing: a big grey disc with
   * one hard rim, overflowing the card and reading as a smudge. Three fixes:
   *
   *   • WARM AMBER, not navy. Navy was meant to read as a shadow, but on a pastel
   *     card with a pink/orange palette it matched nothing and looked like dirt.
   *     Amber is the same family as the streak badge and the prompt band, so it reads
   *     as light coming OFF the character.
   *
   *   • N CONCENTRIC STROKES, not a fill plus an outline. Each ring is wider and
   *     `speakGlowFalloff` times fainter than the one inside it, so the stack fades to
   *     nothing at its edge — a real glow instead of a flat shape.
   *
   *   • LOCAL COORDINATES. THE BUG IN THE FIRST ATTEMPT: the ring was drawn at
   *     `(farmerCx, farmerCy)` and then SCALED. A Graphics object scales about its own
   *     origin (0,0), so growing it by 1.1 both grew the circle AND translated it away
   *     from the farmer by a tenth of its position — the highlight visibly detached
   *     sideways. Drawing at (0,0) and positioning the Graphics object fixes it, so
   *     the pulse grows in place.
   *
   * `haloR` is the radius of the white spotlight he already stands on, so the glow
   * always starts just OUTSIDE it whatever the art size is.
   */
  buildSpeakingHighlight(haloR) {
    // Positioned at the farmer, drawn at local (0,0) — see the coordinate note above.
    this.speakGlow = this.add
      .graphics({ x: HERO.farmerCx, y: HERO.farmerCy })
      .setDepth(HERO.depth + 1)
      .setAlpha(0);

    // Innermost ring first, so the fainter outer rings paint OVER it and the stack
    // reads as one soft edge rather than as several visible circles.
    for (let i = 0; i < HERO.speakGlowRings; i += 1) {
      const r = haloR * HERO.speakGlowBaseScale + haloR * HERO.speakGlowSpread * i;
      const alpha = HERO.speakGlowAlpha * HERO.speakGlowFalloff ** i;
      const w = HERO.speakGlowStrokeW + HERO.speakGlowStrokeGrow * i;

      this.speakGlow.lineStyle(w, HERO.speakGlowColor, alpha);
      this.speakGlow.strokeCircle(0, 0, r);
    }

    this.speakTween = null;
    this.speaking = false;
  }

  /**
   * Starts or stops the talking highlight.
   *
   * Called from the voice player's EDGE-TRIGGERED `onSpeakingChange`, so it runs once
   * per sentence rather than once per clip — restarting a looping tween on each of
   * the three clips would make the pulse visibly stutter.
   *
   * Every fade target is an ABSOLUTE alpha, never `alpha * factor`: a relative value
   * compounds and fades to nothing within a second.
   */
  setSpeaking(speaking) {
    this.speaking = speaking;
    if (!this.speakGlow) return;

    this.tweens.killTweensOf(this.speakGlow);

    if (!speaking) {
      if (this.speakTween) {
        this.speakTween.stop();
        this.speakTween = null;
      }
      this.tweens.add({
        targets: this.speakGlow,
        alpha: 0,
        duration: HERO.speakFadeMs,
        ease: 'Sine.easeOut',
      });
      return;
    }

    this.tweens.add({
      targets: this.speakGlow,
      alpha: 1,
      duration: HERO.speakFadeMs,
      ease: 'Sine.easeOut',
    });

    // The individual ring alphas are baked into the stroke styles, so the object's own
    // alpha is a clean 0..1 master fade and the pulse only ever touches scale.
    this.speakTween = this.tweens.add({
      targets: this.speakGlow,
      scale: HERO.speakPulseScale,
      duration: HERO.speakPulseMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /**
   * The farmer is tappable: tapping him re-speaks this round's question.
   *
   * The hit rect is OVERSIZED and centred on him rather than following the art's
   * bounds, because the art has transparent padding on all four sides — its own
   * bounds include empty pixels a child should not have to hit.
   *
   * Bound on the RECT, not the Image: Phaser cannot give a reliable hit shape to an
   * object whose texture has transparent margins.
   */
  buildFarmerTapTarget() {
    const size = HERO.farmerHeight * 1.25;

    this.farmerHit = this.add
      .rectangle(HERO.farmerCx, HERO.farmerCy, size, size, 0x000000, 0)
      .setDepth(HERO.depth + 3)
      .setInteractive({ useHandCursor: true });

    // A small speaker glyph, so the target is DISCOVERABLE. Without it the farmer
    // looks like decoration and nobody thinks to touch him. It is tinted dark amber
    // rather than left as a full-colour emoji, so it belongs to the highlight's
    // palette instead of sitting on his shoulder as another sticker.
    const hintY = HERO.farmerCy + HERO.farmerHeight * 0.42;

    this.farmerHint = this.add
      .text(HERO.farmerCx + HERO.farmerHeight * 0.42, hintY, HERO.speakHint, {
        fontSize: HERO.speakHintSize,
        color: HERO.speakHintColor,
      })
      .setOrigin(0.5)
      .setAlpha(HERO.speakHintAlpha)
      .setDepth(HERO.depth + 3);

    // A slow bob, so the eye finds it without it competing with the speaking pulse.
    this.tweens.add({
      targets: this.farmerHint,
      y: hintY - HERO.speakHintBobPx,
      duration: HERO.speakHintBobMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.farmerHit.on('pointerup', () => {
      if (this.phase !== 'playing') return;
      this.voice?.speakPrompt(this.round);

      // A tiny squash, so the tap has an immediate physical answer even before the
      // first clip starts.
      this.tweens.add({
        targets: this.farmer,
        scale: this.farmerBaseScale * 0.94,
        duration: 90,
        yoyo: true,
        ease: 'Sine.easeOut',
        onComplete: () => this.farmer.setScale(this.farmerBaseScale),
      });
    });
  }

  shakeFarmer() {
    this.tweens.killTweensOf(this.farmer);
    this.farmer
      .setAngle(0)
      .setScale(this.farmerBaseScale)
      .setY(HERO.farmerCy);

    this.tweens.add({
      targets: this.farmer,
      angle: { from: -HERO.farmerShakeDeg, to: HERO.farmerShakeDeg },
      duration: HERO.farmerShakeMs / 4,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      onComplete: () => this.startFarmerIdle(),
    });
  }

  /** Draws the prompt band in either its normal or its "fix the count" state. */
  drawPromptBand(wrong) {
    const inset = HERO.promptInsetX;
    const h = HERO.promptBottom - HERO.promptTop;

    this.promptBand.clear();
    this.promptBand.fillStyle(
      wrong ? HERO.promptWrongFill : HERO.promptFill,
      1
    );
    this.promptBand.fillRoundedRect(
      PANEL.left + inset,
      HERO.promptTop,
      COL_W - inset * 2,
      h,
      HERO.promptRadius
    );
    this.promptBand.lineStyle(
      HERO.promptBorderW,
      wrong ? HERO.promptWrongBorder : HERO.promptBorderColor,
      1
    );
    this.promptBand.strokeRoundedRect(
      PANEL.left + inset,
      HERO.promptTop,
      COL_W - inset * 2,
      h,
      HERO.promptRadius
    );
  }

  /**
   * Puts a sentence in the prompt band.
   *
   * `wrong` swaps the band and the words to their red state. Both states use the
   * same geometry, so nothing on screen moves when a check fails.
   *
   * In the normal state the AMOUNT is split out of the sentence and drawn larger,
   * in the hero pink, with a white outline — it is the one word in the game a child
   * has to read out, so it must not be the same size as "Farmer Finn needs". In the
   * wrong state the text is one short phrase with no amount, so it is drawn plain.
   */
  setPrompt(pieces, wrong = false) {
    this.promptParts.removeAll(true);
    this.drawPromptBand(wrong);

    const cy = (HERO.promptTop + HERO.promptBottom) / 2;
    const base = { fontFamily: FONT, fontStyle: 'bold' };

    if (wrong) {
      this.promptParts.add(
        this.add
          .text(this.scale.width / 2, cy, pieces.before, {
            ...base,
            fontSize: HERO.promptSize,
            color: HERO.promptWrongColor,
            align: 'center',
            wordWrap: { width: COL_W - HERO.promptWrapInset * 2 },
          })
          .setOrigin(0.5)
      );
      return;
    }

    // The three pieces share origin (0, 0.5) and one baseline, so the big number is
    // vertically centred on the same line as the small words rather than hanging
    // below them.
    const before = this.add
      .text(0, cy, pieces.before, {
        ...base,
        fontSize: HERO.promptSize,
        color: HERO.promptColor,
      })
      .setOrigin(0, 0.5);

    const isWord = pieces.value.length > 2;
    const value = this.add
      .text(0, cy, pieces.value, {
        ...base,
        fontSize: isWord ? HERO.promptValueSizeWord : HERO.promptValueSizeNumeral,
        color: HERO.promptValueColor,
      })
      .setOrigin(0, 0.5)
      // The outline is what separates a big pink word from both the pale band and
      // the brown text either side of it.
      .setStroke(HERO.promptValueOutlineColor, HERO.promptValueOutlineW);

    const after = this.add
      .text(0, cy, pieces.after, {
        ...base,
        fontSize: HERO.promptSize,
        color: HERO.promptColor,
      })
      .setOrigin(0, 0.5);

    // Measured then centred as a group: the prompt's own width changes every round
    // (a numeral is narrower than "seven"), so a fixed centre would drift.
    value.x = before.width + HERO.promptValueGapPx;
    after.x = value.x + value.width + HERO.promptValueGapPx;

    const totalW = after.x + after.width;
    const left = this.scale.width / 2 - totalW / 2;

    // If the line would overflow the band, shrink all three by the same factor
    // rather than letting the last word run under the border.
    const maxW = COL_W - HERO.promptWrapInset * 2;
    const fit = Math.min(1, maxW / Math.max(totalW, 1));
    [before, value, after].forEach((part) => {
      part.x = left + part.x;
      part.setScale(fit);
      // setScale above scales about the origin, so the group stays left-aligned on
      // `left` and grows outward — which is what keeps the row centred.
    });

    this.promptParts.add([before, value, after]);
  }

  /** Restores the round's own question, in the normal style. */
  restorePrompt() {
    this.setPrompt(farmerPromptParts(this.round), false);
  }

  refreshStreakBadge() {
    if (this.streak < HERO.streakMin) {
      this.streakBadge.setVisible(false);
      return;
    }

    this.streakBadgeText.setText(`\uD83D\uDD25${this.streak}`);
    const w = this.streakBadgeText.width + HERO.streakBadgePadX * 2;
    const h = this.streakBadgeText.height + HERO.streakBadgePadY * 2;

    this.streakBadgeBg.clear();
    this.streakBadgeBg.fillStyle(HERO.streakBadgeFill, 1);
    this.streakBadgeBg.fillRoundedRect(-w / 2, -h / 2, w, h, HERO.streakBadgeRadius);
    this.streakBadge.setVisible(true);
  }

  /**
   * Rebuilds the right half of the hero for the current round: the target number
   * and its ten-dot tally.
   *
   * The number is the ONLY place the target is shown as a figure, which is why word
   * rounds still print the spelled form large here — the prompt below repeats it in
   * a sentence, so a child who cannot yet read one of the two forms has the other.
   */
  rebuildHeroNumber() {
    this.heroParts.removeAll(true);

    const round = this.round;
    const isWord = round.format === 'word';

    const number = this.add
      .text(HERO.numberCx, HERO.numberY, targetLabel(round), {
        fontSize: isWord ? HERO.numberSizeWord : HERO.numberSizeNumeral,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HERO.numberColor,
      })
      .setOrigin(0.5);

    // The tally: 5 + 5 hollow/filled dots, centred under the number.
    const grid = this.add.graphics();
    const step = HERO.dotRadius * 2 + HERO.dotGapPx;
    const rows = 2;
    const rowStep = HERO.dotRadius * 2 + HERO.dotsRowGapPx;
    const rowW =
      HERO.dotsPerRow * HERO.dotRadius * 2 + (HERO.dotsPerRow - 1) * HERO.dotGapPx;

    for (let i = 0; i < rows * HERO.dotsPerRow; i += 1) {
      const filled = i < round.target;
      const row = Math.floor(i / HERO.dotsPerRow);
      const col = i % HERO.dotsPerRow;

      const x = HERO.numberCx - rowW / 2 + HERO.dotRadius + col * step;
      const y = HERO.dotsY + (row - (rows - 1) / 2) * rowStep;

      grid.fillStyle(filled ? HERO.dotFilledColor : HERO.dotEmptyColor, 1);
      grid.fillCircle(x, y, HERO.dotRadius);
      if (!filled) {
        grid.lineStyle(HERO.dotEmptyBorderW, HERO.dotEmptyBorderColor, 1);
        grid.strokeCircle(x, y, HERO.dotRadius);
      }
    }

    this.heroParts.add([number, grid]);
  }

  // ---------------------------------------------------------------------------
  // PANELS — the Orchard and the Basket.
  // ---------------------------------------------------------------------------
  buildPanels() {
    this.orchardView = this.buildPanel(PANEL.orchardTop, {
      fill: PANEL.orchardFill,
      fillAlpha: PANEL.orchardFillAlpha,
      border: PANEL.orchardBorder,
      borderAlpha: PANEL.orchardBorderAlpha,
      highlight: PANEL.orchardHighlight,
      highlightRadius: PANEL.radius - PANEL.highlightInset,
      label: PANEL.orchardLabel,
      emptyText: PANEL.emptyTextOrchard,
      emptyColor: PANEL.emptyColorOrchard,
    });

    // THE BASKET IS PAINTED ART, not a drawn panel: no fill, no rim, no inner
    // hairline. What is left on top of the image is the label chip and the
    // drag-over ring.
    this.basketView = this.buildPanel(PANEL.basketTop, {
      image: PANEL.basketImageKey,
      highlight: PANEL.basketHighlight,
      highlightRadius: PANEL.basketHighlightRadius,
      label: PANEL.basketLabelTemplate(0),
      emptyText: PANEL.emptyTextBasket,
      emptyColor: PANEL.emptyColorBasket,
    });
  }

  /**
   * Builds one panel — the drawn Orchard tray, or the painted Basket.
   *
   * The `image` style is the basket: the art is fitted to the panel's WIDTH, and
   * if that would overflow the panel vertically it falls back to a height fit, so
   * a differently-proportioned basket needs no tuning change. The content area is
   * then derived from the art's own box (see contentRect), because the pieces have
   * to land INSIDE the weave rather than on its rim.
   */
  buildPanel(top, style) {
    const items = [];

    if (!style.image) {
      // The drawn panel: shadow, translucent fill, rim and inner hairline.
      const shadow = this.add.graphics();
      shadow.fillStyle(0x0b1e33, PANEL.shadowAlpha);
      shadow.fillRoundedRect(
        PANEL.left,
        top + PANEL.shadowDrop,
        COL_W,
        PANEL.h,
        PANEL.radius
      );

      const bg = this.add.graphics();
      bg.fillStyle(style.fill, style.fillAlpha);
      bg.fillRoundedRect(PANEL.left, top, COL_W, PANEL.h, PANEL.radius);
      bg.lineStyle(PANEL.borderW, style.border, style.borderAlpha);
      bg.strokeRoundedRect(PANEL.left, top, COL_W, PANEL.h, PANEL.radius);

      // Two concentric outlines is what makes a panel look drawn rather than
      // blocked in with a single colour.
      bg.lineStyle(PANEL.innerW, 0xffffff, PANEL.innerAlpha);
      bg.strokeRoundedRect(
        PANEL.left + PANEL.innerInset,
        top + PANEL.innerInset,
        COL_W - PANEL.innerInset * 2,
        PANEL.h - PANEL.innerInset * 2,
        PANEL.radius - PANEL.innerInset
      );

      items.push(shadow, bg);
    } else if (this.textures.exists(style.image)) {
      const source = this.textures.get(style.image).source[0];

      // Fit to the panel's width first; if the art is tall enough to overflow the
      // panel, fit by height instead. This is the FIT rule, not the cover rule the
      // backdrop uses: the basket must be COMPLETE, never cropped.
      let drawW = COL_W;
      let drawH = (source.height / source.width) * drawW;
      if (drawH > PANEL.h) {
        drawH = PANEL.h;
        drawW = (source.width / source.height) * drawH;
      }

      const cx = PANEL.left + COL_W / 2;
      const cy = top + PANEL.h / 2;

      // A soft dark halo behind the art, so the basket separates from the meadow
      // even where the background is a similar value.
      const halo = this.add.graphics();
      halo.fillStyle(PANEL.basketHaloColor, PANEL.basketHaloAlpha);
      halo.fillRoundedRect(
        cx - drawW / 2 - PANEL.basketHaloSpreadPx,
        cy - drawH / 2 + PANEL.shadowDrop,
        drawW + PANEL.basketHaloSpreadPx * 2,
        drawH,
        PANEL.radius
      );

      items.push(halo, this.add.image(cx, cy, style.image).setDisplaySize(drawW, drawH));
    } else {
      // The art failed to load. A translucent tray is still usable and, crucially,
      // still shows where the basket IS — an invisible drop zone would make the
      // game unplayable rather than merely plain.
      const fallback = this.add.graphics();
      fallback.fillStyle(PANEL.orchardFill, PANEL.orchardFillAlpha);
      fallback.fillRoundedRect(PANEL.left, top, COL_W, PANEL.h, PANEL.radius);
      fallback.lineStyle(PANEL.borderW, PANEL.orchardBorder, PANEL.orchardBorderAlpha);
      fallback.strokeRoundedRect(PANEL.left, top, COL_W, PANEL.h, PANEL.radius);
      items.push(fallback);
    }

    // The drop highlight, drawn on its own graphics object and hidden until a piece
    // is dragged over this panel.
    const highlight = this.add.graphics();
    highlight.lineStyle(PANEL.highlightW, style.highlight, PANEL.highlightAlpha);
    highlight.strokeRoundedRect(
      PANEL.left + PANEL.highlightInset,
      top + PANEL.highlightInset,
      COL_W - PANEL.highlightInset * 2,
      PANEL.h - PANEL.highlightInset * 2,
      style.highlightRadius
    );
    highlight.setVisible(false);
    items.push(highlight);

    // The label chip in the top-left corner.
    const chipText = this.add
      .text(0, 0, style.label, {
        fontSize: PANEL.chipTextSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: PANEL.chipTextColor,
      })
      .setOrigin(0, 0.5);

    const chipX = PANEL.left + PANEL.chipOffsetX;
    const chipY = top + PANEL.chipOffsetY + chipText.height / 2 + PANEL.chipPadY;
    const chipShadow = this.add.graphics();
    const chipBg = this.add.graphics();
    chipText.setPosition(chipX + PANEL.chipPadX, chipY);

    // The empty-state hint, centred in the panel's CONTENT area — for the basket
    // that is the middle of the drawn weave, not the middle of the panel box.
    const emptyCx = style.image ? this.basketContentRect(top).cx : COL_CX;
    const emptyCy =
      top + PANEL.itemsInsetTop + (PANEL.h - PANEL.itemsInsetTop) / 2;

    const empty = this.add
      .text(emptyCx, emptyCy, style.emptyText, {
        fontSize: PANEL.emptySize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: style.emptyColor,
      })
      .setOrigin(0.5)
      .setVisible(false);

    const container = this.add
      .container(0, 0, [...items, chipShadow, chipBg, chipText, empty])
      .setDepth(PANEL.depth);

    const view = {
      container,
      top,
      highlight,
      chipText,
      chipShadow,
      chipBg,
      chipX,
      chipY,
      empty,
      // The area pieces are laid out in. For the drawn tray it is the panel inset
      // by itemsInsetTop/itemsInsetX; for the painted basket it is derived from the
      // ART's own box, so the fruit lands inside the weave rather than on its rim.
      content: style.image
        ? this.basketContentRect(top)
        : {
            cx: COL_CX,
            top: top + PANEL.itemsInsetTop,
            width: COL_W - PANEL.itemsInsetX * 2,
          },
    };
    this.setPanelLabel(view, style.label);
    return view;
  }

  /**
   * The basket's usable interior, derived from the DRAWN art's box.
   *
   * The art is fitted to the panel exactly as buildPanel does it, then inset by the
   * `basketContent*Frac` values — so the numbers in tuning.js are fractions of the
   * picture, not of the canvas, and replacing the basket art needs no re-measure.
   */
  basketContentRect(top) {
    const source = this.textures.exists(PANEL.basketImageKey)
      ? this.textures.get(PANEL.basketImageKey).source[0]
      : null;

    if (!source) {
      return {
        cx: COL_CX,
        top: top + PANEL.itemsInsetTop,
        width: COL_W - PANEL.itemsInsetX * 2,
      };
    }

    let drawW = COL_W;
    let drawH = (source.height / source.width) * drawW;
    if (drawH > PANEL.h) {
      drawH = PANEL.h;
      drawW = (source.width / source.height) * drawH;
    }

    const artLeft = PANEL.left + (COL_W - drawW) / 2;
    const artTop = top + (PANEL.h - drawH) / 2;

    const insetX = drawW * PANEL.basketContentInsetXFrac;
    const contentTop = artTop + drawH * PANEL.basketContentTopFrac;
    const contentBottom = artTop + drawH * PANEL.basketContentBottomFrac;

    return {
      cx: artLeft + drawW / 2,
      top: contentTop,
      width: drawW - insetX * 2,
      // Where the pieces' grid must stop. layoutItems uses this to centre a stack
      // that is shorter than the space, so a 1-piece basket sits in the mouth of
      // the basket rather than at its very top.
      bottom: contentBottom,
    };
  }

  setPanelLabel(view, text) {
    view.chipText.setText(text);

    const w = view.chipText.width + PANEL.chipPadX * 2;
    const h = view.chipText.height + PANEL.chipPadY * 2;

    view.chipShadow.clear();
    view.chipShadow.fillStyle(0x0b1e33, PANEL.chipShadowAlpha);
    view.chipShadow.fillRoundedRect(
      view.chipX,
      view.chipY - h / 2 + PANEL.chipShadowDrop,
      w,
      h,
      PANEL.chipRadius
    );

    view.chipBg.clear();
    view.chipBg.fillStyle(PANEL.chipFill, PANEL.chipAlpha);
    view.chipBg.fillRoundedRect(view.chipX, view.chipY - h / 2, w, h, PANEL.chipRadius);
  }

  // ---------------------------------------------------------------------------
  // ITEMS — the harvest pieces.
  //
  // One rounded card with a shadow and the emoji on it, plus a hit rect from
  // tuning. The TILT is applied to a nested visual container, never to the hit
  // rect: a rotated rectangle carries a bigger bounding box and could overlap the
  // neighbour beside it, stealing its gesture.
  // ---------------------------------------------------------------------------
  buildItemViews() {
    this.destroyItemViews();
    this.round.items.forEach((item) => {
      this.itemViews[item.id] = this.makeItemView(item);
    });
    // Placed immediately, so the first frame is never a pile at the origin.
    this.layoutItems(false, null);
  }

  destroyItemViews() {
    Object.values(this.itemViews).forEach((view) => {
      this.tweens.killTweensOf(view.container);
      view.container.destroy(true);
    });
    this.itemViews = {};
  }

  makeItemView(item) {
    const container = this.add.container(0, 0).setDepth(ITEM.depth);
    const visual = this.add.container(0, 0).setAngle(item.rotation);

    const shadow = this.add.graphics();
    shadow.fillStyle(0x0b1e33, ITEM.shadowAlpha);
    shadow.fillRoundedRect(
      -ITEM.tileW / 2,
      -ITEM.tileH / 2 + ITEM.shadowDrop,
      ITEM.tileW,
      ITEM.tileH,
      ITEM.cardRadius
    );

    const bg = this.add.graphics();
    bg.fillStyle(ITEM.cardFill, ITEM.cardAlpha);
    bg.fillRoundedRect(
      -ITEM.tileW / 2,
      -ITEM.tileH / 2,
      ITEM.tileW,
      ITEM.tileH,
      ITEM.cardRadius
    );

    const emoji = this.add
      .text(0, 0, this.round.item.emoji, { fontSize: ITEM.emojiSize })
      .setOrigin(0.5)
      .setPadding(0, ITEM.emojiPadY, 0, ITEM.emojiPadY);

    visual.add([shadow, bg, emoji]);

    // THE HIT RECT IS THE CONTROL, SIZED TO THE WHOLE CARD. A Graphics has no
    // bounds to hit-test against and a bare emoji Text hit box hugs the glyph —
    // neither is grabbable by a child. Sizing it to the card means the visual and
    // the drag target can never disagree.
    const hit = this.add
      .rectangle(0, 0, ITEM.tileW, ITEM.tileH, 0x000000, 0)
      .setInteractive({ useHandCursor: true });

    container.add([visual, hit]);

    // STOP PROPAGATION. Phaser dispatches pointer events to EVERY interactive
    // object under the finger, so without this a tap on a piece lying over its own
    // panel would also fire whatever the panel handles.
    hit.on('pointerdown', (_pointer, _x, _y, event) => {
      event.stopPropagation();
    });
    hit.on('pointerup', (_pointer, _x, _y, event) => {
      event.stopPropagation();
      // A drag has already resolved this gesture; the pointerup that follows a
      // drop must not also be read as a tap.
      if (this.isPointerLocked()) return;
      this.onItemTapped(item.id);
    });

    // DRAGGABLE. setInteractive above already created the input record, so the
    // draggable flag is set through Phaser's own API rather than a second
    // interactive config (which would replace the hit area).
    this.input.setDraggable(hit);
    hit.on('dragstart', (pointer) => this.beginDrag(item.id, pointer));
    hit.on('drag', (pointer) => this.updateDrag(pointer));
    hit.on('dragend', (pointer) => this.endDrag(pointer));

    return { id: item.id, container, visual, hit };
  }

  /**
   * Where a piece rests, given its location and its index within that location.
   *
   * PURE ARITHMETIC from the panel's own content rect, so it is reproducible and
   * never inferred from where a tween happened to stop. Each row is centred on the
   * CONTENT area (not on the canvas — the basket's art is inset, so those are not
   * the same point), and rows are counted from the data rather than from a running
   * counter, so a piece leaving a panel re-flows the rest without gaps.
   *
   * A stack shorter than the space is CENTRED in it, which is what keeps a
   * one-piece basket sitting in the mouth of the basket instead of at its top rim.
   */
  slotFor(location, index, totalInLocation) {
    const panel = location === BASKET ? this.basketView : this.orchardView;
    const { cx, top, bottom } = panel.content;

    const row = Math.floor(index / ITEMS_PER_ROW);
    const col = index % ITEMS_PER_ROW;
    const inRow = Math.min(ITEMS_PER_ROW, totalInLocation - row * ITEMS_PER_ROW);
    const rowW = inRow * ITEM.tileW + (inRow - 1) * ITEM.gapX;

    const rowCount = Math.ceil(totalInLocation / ITEMS_PER_ROW);
    const blockH = rowCount * ITEM.tileH + (rowCount - 1) * ITEM.gapY;

    // The orchard has no `bottom` rail (its tray is a fixed inset), so it falls
    // back to top-aligned, which is what a tray of laid-out fruit should be.
    const blockTop =
      typeof bottom === 'number'
        ? top + Math.max(0, (bottom - top - blockH) / 2)
        : top;

    return {
      x: cx - rowW / 2 + ITEM.tileW / 2 + col * (ITEM.tileW + ITEM.gapX),
      y: blockTop + ITEM.tileH / 2 + row * (ITEM.tileH + ITEM.gapY),
    };
  }

  layoutItems(animate, focusId) {
    const counters = { [ORCHARD]: 0, [BASKET]: 0 };

    // The totals are needed up front so each row can be centred on its own length
    // rather than on the widest row in the panel.
    const totals = {
      [ORCHARD]: countAt(this.round.items, ORCHARD),
      [BASKET]: countAt(this.round.items, BASKET),
    };

    this.round.items.forEach((item) => {
      const view = this.itemViews[item.id];
      if (!view) return;

      const index = counters[item.location];
      counters[item.location] += 1;
      const target = this.slotFor(item.location, index, totals[item.location]);

      this.tweens.killTweensOf(view.container);

      if (animate) {
        this.tweens.add({
          targets: view.container,
          x: target.x,
          y: target.y,
          duration: ITEM.flyMs,
          ease: ITEM.flyEase,
          onComplete: () => this.settleItem(view, item.id === focusId),
        });
      } else {
        view.container.setPosition(target.x, target.y).setScale(1).setAlpha(1);
      }
    });

    this.orchardView.empty.setVisible(totals[ORCHARD] === 0);
    this.basketView.empty.setVisible(totals[BASKET] === 0);
  }

  // Lands a piece: restores its resting scale and gives the piece the child just
  // moved a small hop, so the destination reads as accepting it.
  settleItem(view, hop) {
    if (!view?.container?.scene) return;

    this.tweens.killTweensOf(view.container);
    view.container.setScale(1).setAlpha(1);

    if (!hop) return;
    this.tweens.add({
      targets: view.container,
      scale: ITEM.landScale,
      duration: ITEM.landMs / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => view.container.setScale(1),
    });
  }

  // ---------------------------------------------------------------------------
  // DRAG AND DROP
  // ---------------------------------------------------------------------------

  /** True while a just-finished drag's trailing pointerup must be ignored. */
  isPointerLocked() {
    return this.time.now < this.pointerLockUntil;
  }

  lockPointer() {
    this.pointerLockUntil = this.time.now + DROP.pointerLockMs;
  }

  /**
   * A press has become a DRAG.
   *
   * `pointer` seeds the clone's position so the piece appears under the finger
   * immediately, rather than jumping on the first drag tick.
   */
  beginDrag(id, pointer) {
    if (this.phase !== 'playing' || this.dragSession) return;

    const item = this.round.items.find((it) => it.id === id);
    const view = this.itemViews[id];
    if (!item || !view) return;

    // The clone is built the same way the resting piece is, so there is no second
    // visual language for "the thing you are holding".
    const clone = this.add.container(pointer.worldX, pointer.worldY).setDepth(ITEM.liftDepth);
    const visual = this.add.container(0, 0);

    const shadow = this.add.graphics();
    shadow.fillStyle(0x0b1e33, ITEM.shadowAlpha * 1.4);
    shadow.fillRoundedRect(
      -ITEM.tileW / 2,
      -ITEM.tileH / 2 + ITEM.shadowDrop * 2,
      ITEM.tileW,
      ITEM.tileH,
      ITEM.cardRadius
    );

    const bg = this.add.graphics();
    bg.fillStyle(ITEM.cardFill, 1);
    bg.fillRoundedRect(
      -ITEM.tileW / 2,
      -ITEM.tileH / 2,
      ITEM.tileW,
      ITEM.tileH,
      ITEM.cardRadius
    );
    bg.lineStyle(3, 0xffffff, 0.9);
    bg.strokeRoundedRect(
      -ITEM.tileW / 2,
      -ITEM.tileH / 2,
      ITEM.tileW,
      ITEM.tileH,
      ITEM.cardRadius
    );

    const emoji = this.add
      .text(0, 0, this.round.item.emoji, { fontSize: ITEM.emojiSize })
      .setOrigin(0.5)
      .setPadding(0, ITEM.emojiPadY, 0, ITEM.emojiPadY);

    visual.add([shadow, bg, emoji]);
    clone.add(visual);
    visual.setAngle(item.rotation);
    clone.setScale(ITEM.liftScale);

    // The source dims and its own tweens stop, so a piece cannot be mid-hop while
    // it is also being carried.
    this.tweens.killTweensOf(view.container);
    view.container.setAlpha(ITEM.sourceAlpha);

    this.dragSession = { id, clone, visual, from: item.location };
    this.playPop();
    this.setDropTarget(this.zoneAt(pointer.worldX, pointer.worldY));
  }

  /** The clone follows the finger and the panel underneath lights up. */
  updateDrag(pointer) {
    const session = this.dragSession;
    if (!session) return;

    session.clone.x = pointer.worldX;
    session.clone.y = pointer.worldY;

    // The dropped-into zone is recomputed on every move: that is what makes the
    // highlight real-time rather than on release.
    const target = this.zoneAt(pointer.worldX, pointer.worldY);
    if (target !== this.dropTarget) this.setDropTarget(target);
  }

  /**
   * Releases the drag.
   *
   * The decision is made from the CLONE's final position rather than from Phaser's
   * `drop` event: `drop` needs an interactive drop zone whose bounds overlap the
   * clone, and a clone at the top depth is not a registered draggable target — so
   * asking "which panel is under this point" directly is both simpler and exactly
   * what we mean.
   */
  endDrag(pointer) {
    const session = this.dragSession;
    if (!session) return;

    const x = pointer?.worldX ?? session.clone.x;
    const y = pointer?.worldY ?? session.clone.y;
    const target = this.zoneAt(x, y);

    this.dragSession = null;
    this.setDropTarget(null);
    this.lockPointer();

    const view = this.itemViews[session.id];

    // Released over nothing, or back over its own panel: the clone is tweened away
    // and the piece never moved, so the child can simply try again.
    if (!target || target === session.from) {
      this.fadeCloneAway(session.clone);
      view?.container.setAlpha(1);
      return;
    }

    // CONTINUITY: park the real piece where the finger released it, so the flight
    // into its new slot starts from the drop point. Without this the piece visibly
    // jumps back to where it was picked up and then animates from there, which
    // reads as the drop having been rejected.
    session.clone.destroy(true);
    if (view) {
      view.container.setPosition(x, y).setAlpha(1);
    }

    this.movePiece(session.id, target);
  }

  /** A rejected drag: the clone shrinks and fades where it was released. */
  fadeCloneAway(clone) {
    if (!clone?.scene) return;
    this.tweens.add({
      targets: clone,
      alpha: 0,
      scale: clone.scale * 0.7,
      duration: ITEM.returnMs,
      ease: 'Sine.easeIn',
      onComplete: () => clone.destroy(true),
    });
  }

  /**
   * Which panel a point is over: ORCHARD, BASKET or null.
   *
   * Both panels are checked with a generous margin, because a child releasing just
   * outside the edge clearly meant that panel.
   */
  zoneAt(x, y) {
    const margin = DROP.snapMarginPx;
    const withinX = x >= PANEL.left - margin && x <= PANEL.right + margin;

    if (!withinX) return null;

    if (
      y >= PANEL.basketTop - margin &&
      y <= PANEL.basketTop + PANEL.h + margin
    ) {
      return BASKET;
    }
    if (
      y >= PANEL.orchardTop - margin &&
      y <= PANEL.orchardTop + PANEL.h + margin
    ) {
      return ORCHARD;
    }
    return null;
  }

  /** Lights the panel under the finger, and clears the previous one. */
  setDropTarget(target) {
    this.dropTarget = target;

    [
      [this.orchardView, ORCHARD],
      [this.basketView, BASKET],
    ].forEach(([view, zone]) => {
      view.highlight.setVisible(target === zone);
    });
  }

  /**
   * A piece was tapped rather than dragged.
   *
   * Below DROP.dragThresholdPx a gesture stays a tap, and the obvious thing for a
   * tap on a piece to do is send it to the other panel. Guarded by `phase`,
   * because an overlay above the pieces does not swallow pointer events.
   */
  onItemTapped(id) {
    if (this.phase !== 'playing' || this.dragSession) return;

    const item = this.round.items.find((it) => it.id === id);
    if (!item) return;

    this.movePiece(id, item.location === ORCHARD ? BASKET : ORCHARD);
  }

  /** Applies a move — the single place a piece's location ever changes. */
  movePiece(id, destination) {
    this.round = {
      ...this.round,
      items: moveItem(this.round.items, id, destination),
    };

    this.playDrop();
    this.refreshBasketState(id);
  }

  /**
   * Re-lays the pieces and everything derived from them: the basket chip, the
   * spoken count and the empty hints.
   */
  refreshBasketState(focusId) {
    const basketCount = countAt(this.round.items, BASKET);

    this.setPanelLabel(this.basketView, PANEL.basketLabelTemplate(basketCount));
    this.layoutItems(true, focusId);

    if (basketCount > 0) this.voice?.speakCount(basketCount);

    // Clear any correction toast: the child has changed the basket, so the old
    // advice is stale.
    this.hideFeedback();
  }

  /** Drops an in-flight drag without applying it (round teardown, restart). */
  cancelDrag() {
    const session = this.dragSession;
    if (!session) return;

    session.clone?.destroy(true);
    this.itemViews[session.id]?.container.setAlpha(1);
    this.dragSession = null;
    this.setDropTarget(null);
  }

  // ---------------------------------------------------------------------------
  // FEEDBACK TOAST
  // ---------------------------------------------------------------------------
  buildFeedback() {
    this.feedbackShadow = this.add.graphics().setDepth(FEEDBACK.depth - 1);
    this.feedbackBg = this.add.graphics().setDepth(FEEDBACK.depth);
    this.feedbackText = this.add
      .text(this.scale.width / 2, FEEDBACK.y, '', {
        fontSize: FEEDBACK.fontSize,
        fontFamily: FONT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(FEEDBACK.depth + 1);

    [this.feedbackShadow, this.feedbackBg, this.feedbackText].forEach((obj) =>
      obj.setVisible(false)
    );
  }

  showFeedback(result) {
    this.feedbackTimer?.remove(false);

    const fill = result.over ? FEEDBACK.overFill : FEEDBACK.shortFill;
    const color = result.over ? FEEDBACK.overText : FEEDBACK.shortText;

    this.feedbackText.setText(result.message).setColor(color);
    const w = this.feedbackText.width + FEEDBACK.padX * 2;
    const h = this.feedbackText.height + FEEDBACK.padY * 2;
    const cx = this.scale.width / 2;

    this.feedbackShadow.clear();
    this.feedbackShadow.fillStyle(0x0b1e33, FEEDBACK.shadowAlpha);
    this.feedbackShadow.fillRoundedRect(
      cx - w / 2,
      FEEDBACK.y - h / 2 + FEEDBACK.shadowDrop,
      w,
      h,
      FEEDBACK.radius
    );

    this.feedbackBg.clear();
    this.feedbackBg.fillStyle(fill, 1);
    this.feedbackBg.fillRoundedRect(cx - w / 2, FEEDBACK.y - h / 2, w, h, FEEDBACK.radius);

    [this.feedbackShadow, this.feedbackBg, this.feedbackText].forEach((obj) =>
      obj.setVisible(true)
    );
    this.feedbackText.setScale(FEEDBACK.popFromScale);

    this.tweens.add({
      targets: this.feedbackText,
      scale: 1,
      duration: FEEDBACK.popMs,
      ease: 'Back.easeOut',
    });

    this.feedbackTimer = this.time.delayedCall(FEEDBACK.showMs, () =>
      this.hideFeedback()
    );
  }

  /**
   * Clears the correction toast, and puts the question back in the bubble.
   *
   * Both halves matter: the farmer swaps to "Let's fix the count!" for as long as a
   * wrong result is on screen and then reverts. Without the restore the bubble
   * would keep the correction up for the rest of the round, leaving the child with
   * no reminder of the number they are aiming for. The `phase` guard keeps it from
   * painting over a card that is up.
   */
  hideFeedback() {
    if (this.feedbackTimer) {
      this.feedbackTimer.remove(false);
      this.feedbackTimer = null;
    }
    [this.feedbackShadow, this.feedbackBg, this.feedbackText].forEach((obj) =>
      obj?.setVisible(false)
    );

    if (this.phase === 'playing') {
      this.restorePrompt();
    }
  }

  // ---------------------------------------------------------------------------
  // CHECK BUTTON
  // ---------------------------------------------------------------------------
  buildCheckButton() {
    this.checkButton = this.buildGradientButton(
      this.scale.width / 2,
      CHECK.y,
      CHECK.label,
      {
        fontSize: CHECK.fontSize,
        padX: CHECK.padX,
        padY: CHECK.padY,
        topColor: CHECK.topColor,
        bottomColor: CHECK.bottomColor,
        textColor: CHECK.textColor,
        shadowDrop: CHECK.shadowDrop,
        shadowAlpha: CHECK.shadowAlpha,
      },
      () => this.handleCheck()
    );
    this.checkButton.container.setDepth(CHECK.depth);
  }

  /**
   * A gradient pill button — Check, the success card's Next and the completion
   * card's two buttons all come from here.
   *
   * createPillButton paints a single flat colour by design, so a two-stop gradient
   * is drawn here. The tap target is its OWN rectangle, sized to the capsule: a
   * Container cannot be given a reliable hit shape, and the visual and the target
   * must not be able to disagree.
   */
  buildGradientButton(x, y, label, cfg, onTap) {
    const container = this.add.container(x, y);

    const probe = this.add
      .text(0, 0, label, { fontSize: cfg.fontSize, fontFamily: FONT, fontStyle: 'bold' })
      .setVisible(false);
    const w = probe.width + cfg.padX * 2;
    const h = probe.height + cfg.padY * 2;
    probe.destroy();

    const g = this.add.graphics();
    g.fillStyle(0x0b1e33, cfg.shadowAlpha);
    g.fillRoundedRect(-w / 2, -h / 2 + cfg.shadowDrop, w, h, h / 2);
    // A lighter cap across the top third, so the pill reads as a rounded solid
    // rather than a flat fill.
    g.fillGradientStyle(cfg.topColor, cfg.topColor, cfg.bottomColor, cfg.bottomColor, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.fillStyle(0xffffff, 0.16);
    g.fillRoundedRect(-w / 2 + 6, -h / 2 + 5, w - 12, h * 0.3, h * 0.15);

    const text = this.add
      .text(0, 0, label, {
        fontSize: cfg.fontSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: cfg.textColor,
      })
      .setOrigin(0.5);

    const hit = this.add
      .rectangle(0, cfg.shadowDrop / 2, w, h + cfg.shadowDrop, 0x000000, 0)
      .setInteractive({ useHandCursor: true });

    container.add([g, text, hit]);

    hit.on('pointerdown', () => container.setScale(CHECK.pressScale));
    hit.on('pointerout', () => container.setScale(1));
    hit.on('pointerup', () => {
      container.setScale(1);
      onTap();
    });

    return { container, text, hit, width: w, height: h };
  }

  // ---------------------------------------------------------------------------
  // ROUND FLOW
  // ---------------------------------------------------------------------------
  refreshRound() {
    this.phase = 'playing';
    this.hasErred = false;

    // A round can arrive with a drag still in flight if Play again was pressed
    // mid-gesture; a surviving clone would sit over the new board.
    this.cancelDrag();

    this.roundText.setText(HUD.roundTemplate(this.roundIndex + 1, TOTAL_ROUNDS));
    this.refreshDots();
    this.refreshStars();
    this.refreshStreakBadge();

    this.rebuildHeroNumber();
    this.restorePrompt();

    // The basket starts empty every round, so its chip and hint are re-derived
    // rather than inherited from the previous round.
    this.buildItemViews();
    this.setPanelLabel(this.basketView, PANEL.basketLabelTemplate(0));
    this.hideFeedback();

    this.checkButton.container.setVisible(true);

    // SPEAK the question, last — after the board is built, so the sentence can never
    // describe a round that is not on screen yet.
    this.voice?.speakPrompt(this.round);
  }

  /**
   * The Check button.
   *
   * A correct count awards the star and shows the success card. A wrong one tallies
   * a mistake, breaks the streak and shows the correction toast — the round is
   * never lost, and the child simply adjusts and checks again.
   */
  handleCheck() {
    if (this.phase !== 'playing') return;
    this.cancelDrag();

    if (countAt(this.round.items, BASKET) === this.round.target) {
      this.handleCorrect();
      return;
    }
    this.handleWrong();
  }

  handleCorrect() {
    this.phase = 'success';

    this.stars += 1;
    // The star is always awarded (the round WAS completed); the streak only grows
    // when this was the first attempt, which is what `hasErred` tracks.
    this.streak = this.hasErred ? 0 : this.streak + 1;
    this.peakStreak = Math.max(this.peakStreak, this.streak);

    this.refreshStars();
    this.refreshStreakBadge();

    this.checkButton.container.setVisible(false);
    this.hideFeedback();

    // Silence the prompt: the child is already right, so any still-speaking
    // "Farmer Finn needs..." half-sentence would talk over the success card.
    this.voice?.stop();

    this.playSuccess();
    this.burstConfetti(
      this.streak >= CONFETTI.streakForBigBurst
        ? CONFETTI.countStreak
        : CONFETTI.countRound
    );

    this.showSuccessCard();
  }

  handleWrong() {
    const basketCount = countAt(this.round.items, BASKET);
    const result = feedbackFor(basketCount, this.round.target);
    if (!result) return;

    this.hasErred = true;
    this.mistakes += 1;
    this.streak = 0;
    this.refreshStreakBadge();

    this.showFeedback(result);
    // The wrong state is a single short phrase with no amount in it, so it is
    // passed as `before` and drawn plain (see setPrompt).
    this.setPrompt({ before: HERO.promptWrongText }, true);
    this.shakeFarmer();
    // Stop the question before the wrong-sound plays, so the two never overlap.
    this.voice?.stop();
    this.playWrong();

    // The advice points at where to look: too many -> the basket, too few -> the
    // orchard.
    this.nudgePanel(result.over ? this.basketView : this.orchardView, result.over);
  }

  /**
   * A short, directional nudge: a horizontal shake when the child has to REMOVE
   * something, a gentle swell when they have to ADD. The direction is the cue, so
   * the two cases must not look the same.
   */
  nudgePanel(view, shake) {
    const target = view.container;
    this.tweens.killTweensOf(target);

    if (shake) {
      this.tweens.add({
        targets: target,
        x: { from: -PANEL.shakePx, to: PANEL.shakePx },
        duration: PANEL.shakeMs / 4,
        yoyo: true,
        repeat: 1,
        onComplete: () => target.setX(0),
      });
      return;
    }

    this.tweens.add({
      targets: target,
      scale: PANEL.pulseScale,
      duration: PANEL.pulseMs / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => target.setScale(1),
    });
  }

  nextRound() {
    const next = this.roundIndex + 1;
    if (next >= TOTAL_ROUNDS) {
      this.finishRun();
      return;
    }

    this.clearOverlays();
    this.roundIndex = next;
    this.round = generateRound(
      next,
      this.round.category.key,
      this.plan[next].target,
      this.plan[next].format
    );
    this.refreshRound();
  }

  restartRun() {
    this.clearOverlays();
    this.scene.restart();
  }

  finishRun() {
    this.phase = 'complete';
    this.roundText.setText(HUD.roundTemplate(TOTAL_ROUNDS, TOTAL_ROUNDS));

    // Emitted once, here: Game.jsx turns it into logPlaySession. `game` there must
    // equal the registry's progressKey ('game1').
    this.game.events.emit('countwin-complete', {
      stars: this.stars,
      totalRounds: TOTAL_ROUNDS,
      peakStreak: this.peakStreak,
      mistakes: this.mistakes,
      elapsedSeconds: Math.round((this.time.now - this.startTime) / 1000),
    });

    this.burstConfetti(CONFETTI.countComplete);
    this.time.delayedCall(400, () => this.showCompleteScreen());
  }

  clearOverlays() {
    // Immediate, not animated: this runs on the way into the next round or into
    // scene.restart(), where a tween would be cancelled mid-flight anyway.
    this.cancelDrag();
    this.successPanel?.destroy(true);
    this.successPanel = null;
    this.completePanel?.destroy(true);
    this.completePanel = null;
    this.hideFeedback();
  }

  // ---------------------------------------------------------------------------
  // SUCCESS CARD — the between-rounds celebration.
  //
  // It KEEPS a Next button, unlike Which Number's auto-advance: this card is where
  // "You counted three apples" is read, so it is the teaching moment rather than a
  // prompt to dismiss.
  // ---------------------------------------------------------------------------
  showSuccessCard() {
    if (this.successPanel) return;

    const cx = this.scale.width / 2;
    const isLastRound = this.roundIndex + 1 >= TOTAL_ROUNDS;

    // A full-canvas dim, so the board recedes and the card reads as a modal. It is
    // NOT a tap-blocker (Phaser still dispatches to objects underneath), which is
    // why the item and Check handlers are guarded by `phase`.
    const dim = this.add
      .rectangle(
        cx,
        this.scale.height / 2,
        this.scale.width,
        this.scale.height,
        SUCCESS.dimColor,
        SUCCESS.dimAlpha
      )
      .setInteractive();

    const panel = this.add.container(cx, SUCCESS.panelY);

    const shadow = this.add.graphics();
    shadow.fillStyle(0x0b1e33, SUCCESS.panelShadowAlpha);
    shadow.fillRoundedRect(
      -SUCCESS.panelW / 2,
      -SUCCESS.panelH / 2 + SUCCESS.panelShadowDrop,
      SUCCESS.panelW,
      SUCCESS.panelH,
      SUCCESS.panelRadius
    );
    panel.add(shadow);

    const bg = this.add.graphics();
    bg.fillStyle(SUCCESS.panelFill, SUCCESS.panelAlpha);
    bg.fillRoundedRect(
      -SUCCESS.panelW / 2,
      -SUCCESS.panelH / 2,
      SUCCESS.panelW,
      SUCCESS.panelH,
      SUCCESS.panelRadius
    );
    panel.add(bg);

    panel.add(
      this.add
        .text(0, SUCCESS.emojiY, successEmoji(this.streak), {
          fontSize: SUCCESS.emojiSize,
        })
        .setOrigin(0.5)
    );

    panel.add(
      this.add
        .text(0, SUCCESS.titleY, successHeadline(this.streak), {
          fontSize: SUCCESS.titleSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: SUCCESS.titleColor,
        })
        .setOrigin(0.5)
    );

    panel.add(
      this.add
        .text(0, SUCCESS.lineY, successLine(this.round), {
          fontSize: SUCCESS.lineSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: SUCCESS.lineColor,
          align: 'center',
          wordWrap: { width: SUCCESS.panelW - SUCCESS.lineWrapInset * 2 },
        })
        .setOrigin(0.5)
    );

    const button = this.buildGradientButton(
      0,
      SUCCESS.buttonY,
      isLastRound ? SUCCESS.lastLabel : SUCCESS.nextLabel,
      {
        fontSize: SUCCESS.buttonFontSize,
        padX: SUCCESS.buttonPadX,
        padY: SUCCESS.buttonPadY,
        topColor: isLastRound ? SUCCESS.lastTop : SUCCESS.nextTop,
        bottomColor: isLastRound ? SUCCESS.lastBottom : SUCCESS.nextBottom,
        textColor: SUCCESS.buttonText,
        shadowDrop: SUCCESS.buttonShadowDrop,
        shadowAlpha: SUCCESS.buttonShadowAlpha,
      },
      // Deferred a tick so the button's own pointerup finishes unwinding before
      // the handler that destroyed it is torn down with the panel.
      () => this.time.delayedCall(0, () => this.nextRound())
    );
    panel.add(button.container);

    this.popIn(panel, SUCCESS);
    this.successPanel = this.add.container(0, 0, [dim, panel]).setDepth(SUCCESS.depth);
  }

  // ---------------------------------------------------------------------------
  // COMPLETION SCREEN — the results card takes over.
  // ---------------------------------------------------------------------------
  showCompleteScreen() {
    if (this.completePanel) return;

    const cx = this.scale.width / 2;

    const dim = this.add
      .rectangle(
        cx,
        this.scale.height / 2,
        this.scale.width,
        this.scale.height,
        COMPLETE.dimColor,
        COMPLETE.dimAlpha
      )
      .setInteractive();

    const panel = this.add.container(cx, COMPLETE.panelY);

    const shadow = this.add.graphics();
    shadow.fillStyle(0x0b1e33, COMPLETE.panelShadowAlpha);
    shadow.fillRoundedRect(
      -COMPLETE.panelW / 2,
      -COMPLETE.panelH / 2 + COMPLETE.panelShadowDrop,
      COMPLETE.panelW,
      COMPLETE.panelH,
      COMPLETE.panelRadius
    );
    panel.add(shadow);

    const bg = this.add.graphics();
    bg.fillStyle(COMPLETE.panelFill, COMPLETE.panelAlpha);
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
        .text(0, COMPLETE.titleY, completionTitle(this.playerName), {
          fontSize: COMPLETE.titleSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: COMPLETE.titleColor,
          align: 'center',
          wordWrap: { width: COMPLETE.panelW - COMPLETE.titleWrapInset * 2 },
        })
        .setOrigin(0.5)
    );

    panel.add(
      this.add
        .text(0, COMPLETE.subtitleY, starsTemplate(this.stars, TOTAL_ROUNDS), {
          fontSize: COMPLETE.subtitleSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: COMPLETE.subtitleColor,
          align: 'center',
        })
        .setOrigin(0.5)
    );

    // The meter again, in the dark-on-white style.
    const meterLeft = -COMPLETE.meterW / 2;
    const track = this.add.graphics();
    track.fillStyle(COMPLETE.meterTrackFill, 1);
    track.fillRoundedRect(
      meterLeft,
      COMPLETE.meterY - COMPLETE.meterH / 2,
      COMPLETE.meterW,
      COMPLETE.meterH,
      COMPLETE.meterRadius
    );
    panel.add(track);

    const fillW = Phaser.Math.Clamp(this.stars / TOTAL_ROUNDS, 0, 1) * COMPLETE.meterW;
    if (fillW > 0) {
      const fill = this.add.graphics();
      fill.fillStyle(COMPLETE.meterFill, 1);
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
        .text(
          COMPLETE.meterW / 2 + COMPLETE.meterTextGapX,
          COMPLETE.meterY,
          `${this.stars}/${TOTAL_ROUNDS}`,
          {
            fontSize: COMPLETE.meterTextSize,
            fontFamily: FONT,
            fontStyle: 'bold',
            color: COMPLETE.meterTextColor,
          }
        )
        .setOrigin(0, 0.5)
    );

    const buttonStyle = {
      fontSize: COMPLETE.buttonFontSize,
      padX: COMPLETE.buttonPadX,
      padY: COMPLETE.buttonPadY,
      textColor: COMPLETE.buttonText,
      shadowDrop: COMPLETE.buttonShadowDrop,
      shadowAlpha: COMPLETE.buttonShadowAlpha,
    };

    const playAgain = this.buildGradientButton(
      -COMPLETE.buttonOffsetX,
      COMPLETE.buttonY,
      COMPLETE.replayLabel,
      { ...buttonStyle, topColor: COMPLETE.replayTop, bottomColor: COMPLETE.replayBottom },
      // Deferred a tick so the button's own pointerup finishes unwinding before
      // the restart destroys the object holding the handler.
      () => this.time.delayedCall(0, () => this.restartRun())
    );
    panel.add(playAgain.container);

    const home = this.buildGradientButton(
      COMPLETE.buttonOffsetX,
      COMPLETE.buttonY,
      COMPLETE.homeLabel,
      { ...buttonStyle, topColor: COMPLETE.homeTop, bottomColor: COMPLETE.homeBottom },
      () => this.requestHome()
    );
    panel.add(home.container);

    this.popIn(panel, COMPLETE);
    this.completePanel = this.add.container(0, 0, [dim, panel]).setDepth(COMPLETE.depth);
  }

  /** Scale-pop a card in — the shared entrance for every overlay. */
  popIn(panel, cfg) {
    panel.setScale(cfg.popFromScale).setAlpha(0);
    this.tweens.add({
      targets: panel,
      scale: 1,
      alpha: 1,
      duration: cfg.popMs,
      ease: cfg.popEase,
    });
  }

  // ---------------------------------------------------------------------------
  // SFX + CONFETTI
  // ---------------------------------------------------------------------------
  playPop() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.popKey)) return;
    this.sound.play(SFX.popKey, { volume: SFX.popVolume });
  }

  playDrop() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.dropKey)) return;
    this.sound.play(SFX.dropKey, { volume: SFX.dropVolume });
  }

  playSuccess() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.successKey)) return;
    this.sound.play(SFX.successKey, { volume: SFX.successVolume });
  }

  playWrong() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.wrongKey)) return;
    this.sound.play(SFX.wrongKey, { volume: SFX.wrongVolume });
  }

  // A short burst using the shared baked piece textures and plain tweens, which is
  // the cheap option for old school tablets.
  burstConfetti(count) {
    const dotKey = makeConfettiTexture(this);
    const squareKey = makeConfettiSquareTexture(this);
    const { width: W, height: H } = this.scale;

    // Every piece is released ABOVE the canvas (a negative y) with a little
    // vertical spread, so the burst falls IN from the top edge instead of
    // materialising part-way down the screen.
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
