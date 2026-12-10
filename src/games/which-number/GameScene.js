// GameScene.js
// Which Number? (Ollie's Number Reef) — the one and only scene.
//
// The sea and its fish are the backdrop. Ollie asks whether the number just
// before or just after the reference comes next; the child taps the 1..10 row
// to think, then taps one of three spelled answers. A correct answer rolls
// straight into the next round with no panel to dismiss.
//
// Everything visual is drawn from ./tuning.js — there is no inline magic number
// below. Top to bottom on the shared 720x1080 portrait canvas:
//
//   HUD        Home (left) · round + level + dots (centre) · mute (right)
//   Ollie      LARGE octopus on a spotlight
//   bubble     the question
//   slider     1..10 tap row — tap the outer thirds to step, one step per tap
//   answers    three spelled pills
//
// NO DRAGGING anywhere: every control is a plain tap, and the row's outer
// thirds are huge forgiving targets, so nothing needs accuracy.
//
// One scene, no level select: an internal `roundIndex` 0..14 and a `phase` of
// 'playing' -> 'correct' -> next round (or 'complete' after round 15).
import * as Phaser from 'phaser';
import BaseScene from '@/phaser/BaseScene';
import { ensureBgMusic, addMuteButton } from '@/phaser/common/audioState';
import {
  makeConfettiSquareTexture,
  makeConfettiTexture,
} from '@/phaser/common/sceneAssets';
import {
  MAX_NUM,
  MIN_NUM,
  NUMBER_WORDS,
  TOTAL_ROUNDS,
  WINDOW_SIZE,
  buildPlan,
  clamp,
  generateRound,
  getBlockIndex,
  getPromptParts,
  getWindowStart,
} from '@/games/which-number/levels';
import { createVoicePlayer } from '@/games/which-number/voice';
import {
  ANSWERS,
  BACKGROUND_COLOR,
  BUBBLES,
  COMPLETE,
  CONFETTI,
  CORRECT,
  FEEDBACK,
  FISH,
  HUD,
  OLLIE,
  SEA_FLOOR,
  SFX,
  SKY,
  SLIDER,
  START_SCREEN,
} from '@/games/which-number/tuning';

const FONT = 'Fredoka, sans-serif';

// Canvas clear colour for Game.jsx, so the single frame before the sea is
// painted is not a bare canvas.
export { BACKGROUND_COLOR };

export default class GameScene extends BaseScene {
  constructor() {
    super('GameScene');
  }

  create() {
    // scene.restart() re-runs create() on the SAME instance, so every piece of
    // run state is re-initialised here rather than in the constructor —
    // otherwise "Play again" would inherit the first run's round and stars.
    this.plan = buildPlan();
    this.roundIndex = 0;
    this.stars = 0;
    this.streak = 0;
    this.peakStreak = 0;
    this.mistakes = 0;
    this.hasErred = false;
    this.answered = false;
    // 'intro' until the start screen is dismissed. Nothing below plays, and no
    // answer or step can register, while this is not 'playing'.
    this.phase = 'intro';
    this.completePanel = null;
    this.stripTween = null;
    this.startTime = this.time.now;

    this.round = generateRound(0, this.plan[0], null);
    this.highlighted = this.round.reference;
    this.scrollX = 0;

    // The voice player reports every transition into/out of speaking, which is
    // what drives the "Ollie is talking" halo highlight.
    this.voice = createVoicePlayer(this, {
      onSpeakingChange: (speaking) => this.setOllieSpeaking(speaking),
    });

    // THE START SCREEN IS BUILT FIRST AND COVERS EVERYTHING. The sea is painted
    // underneath so the fade-out dissolves into the game rather than into a bare
    // canvas, but the HUD, Ollie, the slider and the answers are NOT built until
    // Play is pressed — that keeps the first frame cheap and guarantees nothing
    // behind the card can take input.
    this.buildBackdrop();
    this.buildStartScreen();

    // A sentence must not keep talking after the player has tapped Home, or
    // after a restart mid-sentence. This tears down only the SCENE's own state:
    // the 'whichnumber-home' listener belongs to Game.jsx and must survive a
    // restart, or the Home button would be dead for every replay.
    this.events.once('shutdown', () => {
      this.stopIntroVoice();
      this.voice?.destroy();
    });
  }

  // ---------------------------------------------------------------------------
  // START SCREEN — the fullscreen instructions card plus the play button.
  //
  // It owns its own voice line (`introVoice`), which is a ONE-SHOT Sound that is
  // stopped explicitly on Play rather than handed to the voice player: the
  // player's queue is used for in-round lines and cancels itself whenever the
  // first question is spoken, which would cut this off for the wrong reason.
  // ---------------------------------------------------------------------------
  buildStartScreen() {
    const { width: W, height: H } = this.scale;

    // The card COVERS the canvas. `Scale.COVER` semantics are computed by hand
    // because the image's aspect rarely matches 720x1080: take the larger of the
    // two scale factors so it always fills, with no letterbox bars.
    this.startImage = this.add.image(W / 2, H / 2, START_SCREEN.imageKey).setDepth(START_SCREEN.depth);

    const frame = this.textures.getFrame(START_SCREEN.imageKey);
    const cover = Math.max(W / frame.width, H / frame.height);
    this.startImage.setScale(cover);

    // The play button, centred horizontally towards the bottom of the card.
    const buttonY = H * START_SCREEN.buttonYFrac;

    // A soft drop shadow, so the button separates from the busy card art.
    this.startButtonShadow = this.add
      .ellipse(
        W / 2,
        buttonY + START_SCREEN.shadowDrop,
        START_SCREEN.shadowBlurPx * 4,
        START_SCREEN.shadowBlurPx,
        0x000000,
        START_SCREEN.shadowAlpha
      )
      .setDepth(START_SCREEN.buttonDepth);

    this.startButton = this.add
      .image(W / 2, buttonY, START_SCREEN.buttonKey)
      .setDepth(START_SCREEN.buttonDepth);

    // Sized from the art's own height, exactly like Ollie — never displayHeight,
    // which a tween would clobber.
    const btnFrame = this.textures.getFrame(START_SCREEN.buttonKey);
    this.startButtonScale = START_SCREEN.buttonHeight / btnFrame.height;
    this.startButton.setScale(this.startButtonScale);

    // A gentle pulse so the button reads as the thing to press.
    this.tweens.add({
      targets: this.startButton,
      scaleX: this.startButtonScale * START_SCREEN.pulseScale,
      scaleY: this.startButtonScale * START_SCREEN.pulseScale,
      duration: START_SCREEN.pulseMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // A generous tap target over the button — the art is the cue, the rectangle
    // is the target, so a child does not have to hit the graphic precisely.
    const hitW = this.startButton.displayWidth * 1.25;
    const hitH = this.startButton.displayHeight * 1.45;
    this.startButtonHit = this.add
      .rectangle(W / 2, buttonY, hitW, hitH, 0x000000, 0)
      .setDepth(START_SCREEN.buttonDepth + 1)
      .setInteractive({ useHandCursor: true });
    this.startButtonHit.on('pointerup', () => this.beginPlay());

    // MUSIC STARTS HERE, ON THE START SCREEN — not when Play is pressed.
    // ensureBgMusic() reuses any existing bgMusic Sound and defers play() until
    // the AudioContext unlocks, so this is safe even if the browser blocks
    // autoplay before a gesture: it simply begins on the first tap.
    ensureBgMusic(this, SFX.bgMusicVolume);

    this.playIntroVoice();
  }

  // Plays the welcome line. Deliberately fire-and-forget: if the browser blocks
  // autoplay before any gesture the clip simply does not play, which is harmless
  // because the card already states everything in words.
  playIntroVoice() {
    if (this.sound.mute || !this.cache.audio.exists(START_SCREEN.voiceKey)) return;
    this.introVoice = this.sound.add(START_SCREEN.voiceKey, {
      volume: START_SCREEN.voiceVolume,
    });
    this.introVoice.once('complete', () => {
      this.introVoice?.destroy();
      this.introVoice = null;
    });
    this.introVoice.play();
  }

  stopIntroVoice() {
    if (!this.introVoice) return;
    this.introVoice.stop();
    this.introVoice.destroy();
    this.introVoice = null;
  }

  /**
   * Play was pressed: cut the intro line, fade the card away, then build the
   * actual game underneath.
   *
   * The play surfaces are built HERE rather than in create() so that nothing
   * behind the start screen exists to take a stray tap, and so the first frame
   * is only as expensive as the sea plus one image.
   */
  beginPlay() {
    if (this.phase !== 'intro') return;

    // The tappable target goes first, so a double tap during the fade cannot
    // restart anything.
    this.startButtonHit?.disableInteractive();
    this.tweens.killTweensOf(this.startButton);

    // CUT THE INTRO LINE IMMEDIATELY — it is explaining the game, and the game is
    // now starting under it.
    this.stopIntroVoice();

    // Build the play surfaces, then populate round 1 BEFORE the fade runs, so the
    // card dissolves onto a fully drawn board instead of an empty sea.
    //
    // refreshRound() sets `phase = 'playing'` itself, which is what allows the
    // first question to be spoken while the card is still fading. That is
    // deliberate: the fade is under half a second and the alternative is a
    // silent, static gap after the child has already pressed Play.
    // The music is NOT started here — it is already running from the start
    // screen (see buildStartScreen), and ensureBgMusic() reuses the same Sound,
    // so calling it again would only re-assert the volume for no benefit.
    this.buildGame();
    this.refreshRound(true);

    const targets = [this.startImage, this.startButton, this.startButtonShadow].filter(Boolean);
    this.tweens.add({
      targets,
      alpha: 0,
      duration: START_SCREEN.fadeMs,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        targets.forEach((t) => t.destroy());
        this.startImage = null;
        this.startButton = null;
        this.startButtonShadow = null;
      },
    });
  }

  // Builds the play surfaces. Extracted so the start screen can defer it.
  buildGame() {
    this.buildHud();
    this.buildOllie();
    this.buildSlider();
    this.buildAnswerRow();
    this.buildVignette();
  }

  // ---------------------------------------------------------------------------
  // BACKDROP — the sea. Purely decorative, behind every play surface.
  // ---------------------------------------------------------------------------
  buildBackdrop() {
    const { width: W, height: H } = this.scale;

    // Two stacked gradient rects, because fillGradientStyle only blends one
    // pair of colours. Painted at the LOWEST depth so every decorative layer
    // below can sit above it.
    const midY = H * SKY.midStop;
    const sky = this.add.graphics().setDepth(-30);
    sky.fillGradientStyle(SKY.top, SKY.top, SKY.mid, SKY.mid, 1);
    sky.fillRect(0, 0, W, midY);
    sky.fillGradientStyle(SKY.mid, SKY.mid, SKY.bottom, SKY.bottom, 1);
    sky.fillRect(0, midY, W, H - midY);

    this.buildBubbles();
    this.buildFish();
    this.buildSeaFloor();
  }

  buildBubbles() {
    const { width: W, height: H } = this.scale;

    for (let i = 0; i < BUBBLES.count; i += 1) {
      const size = Phaser.Math.Between(BUBBLES.sizeMin, BUBBLES.sizeMax);
      const bubble = this.add
        .circle(
          Phaser.Math.Linear(W * BUBBLES.xMinFrac, W * BUBBLES.xMaxFrac, Math.random()),
          H + BUBBLES.spawnBelowPx,
          size / 2,
          BUBBLES.fillColor,
          BUBBLES.fillAlpha
        )
        .setStrokeStyle(2, BUBBLES.lineColor, BUBBLES.lineAlpha)
        .setDepth(BUBBLES.depth);

      // A NEGATIVE delay starts the loop already in progress, so the column is
      // mid-flight on frame 1 instead of all rising off the floor together.
      const rise = Phaser.Math.Between(BUBBLES.riseMinMs, BUBBLES.riseMaxMs);
      this.tweens.add({
        targets: bubble,
        y: -size * 2,
        duration: rise,
        delay: -Math.random() * rise,
        repeat: -1,
        onRepeat: () => {
          bubble.x = Phaser.Math.Linear(
            W * BUBBLES.xMinFrac,
            W * BUBBLES.xMaxFrac,
            Math.random()
          );
          bubble.setScale(Phaser.Math.FloatBetween(0.6, 1.15));
        },
      });
    }
  }

  buildFish() {
    const { width: W, height: H } = this.scale;
    const from = W * FISH.fromFrac;
    const to = W * FISH.toFrac;

    FISH.list.forEach((cfg) => {
      const fish = this.add
        .text(from, H * cfg.yFrac, cfg.emoji, { fontSize: FISH.fontSize })
        .setOrigin(0.5)
        .setAlpha(FISH.alpha)
        .setDepth(FISH.depth);

      this.tweens.add({
        targets: fish,
        x: to,
        duration: cfg.durationMs,
        delay: cfg.delayMs,
        repeat: -1,
        onRepeat: () => {
          fish.y =
            H * Phaser.Math.FloatBetween(FISH.flutterFromFrac, FISH.flutterToFrac);
        },
      });
    });
  }

  buildSeaFloor() {
    const { width: W, height: H } = this.scale;
    const floorH = H * SEA_FLOOR.heightFrac;
    const baseY = H - floorH;

    // Two sine bands rather than the React SVG's bezier paths: the same "two
    // overlapping hills" silhouette, sampled across the width.
    [
      { color: SEA_FLOOR.backColor, alpha: SEA_FLOOR.backAlpha, amp: SEA_FLOOR.backAmpPx, offset: 0 },
      { color: SEA_FLOOR.frontColor, alpha: 1, amp: SEA_FLOOR.frontAmpPx, offset: floorH * 0.4 },
    ].forEach((band) => {
      const g = this.add.graphics().setDepth(SEA_FLOOR.depth);
      g.fillStyle(band.color, band.alpha);
      g.beginPath();
      g.moveTo(0, H);
      g.lineTo(0, baseY + band.offset);

      const steps = 48;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        g.lineTo(W * t, baseY + band.offset - band.amp * Math.sin(t * Math.PI));
      }

      g.lineTo(W, H);
      g.closePath();
      g.fillPath();
    });

    SEA_FLOOR.plants.forEach((plant) => {
      const sprite = this.add
        .text(W * plant.xr, baseY + plant.liftPx, plant.emoji, { fontSize: plant.size })
        .setOrigin(0.5, 1)
        .setDepth(SEA_FLOOR.depth + 1);

      if (plant.swayMs > 0) {
        sprite.setAngle(-SEA_FLOOR.swayDeg);
        this.tweens.add({
          targets: sprite,
          angle: SEA_FLOOR.swayDeg,
          duration: plant.swayMs / 2,
          delay: plant.delayMs,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    });
  }

  // ---------------------------------------------------------------------------
  // HUD — the round readout and mute.
  //
  // THERE IS NO HOME BUTTON, NO STAR METER AND NO TITLE. Home lives OUTSIDE the
  // canvas, in GamePage.jsx's page chrome, so drawing a second one in here was a
  // duplicate that also ate the left of the HUD row. The title restated the game
  // name the child had just tapped, and the meter was decoration. The round
  // counter, level pill and 15 progress dots say everything that matters, and
  // the whole screen above the play area is free for Ollie.
  // ---------------------------------------------------------------------------
  buildHud() {
    addMuteButton(this, HUD.muteX, HUD.y, { anchor: 'center', depth: HUD.depth });

    this.roundText = this.add
      .text(HUD.readoutX, HUD.y + HUD.roundYOffset, '', {
        fontSize: HUD.roundSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HUD.roundColor,
      })
      .setOrigin(0.5)
      .setDepth(HUD.depth);

    this.levelPill = this.createPillButton(HUD.readoutX, HUD.y + HUD.pillYOffset, '', {
      fontSize: HUD.pillSize,
      paddingX: HUD.pillPaddingX,
      paddingY: HUD.pillPaddingY,
      borderColor: 0xffffff,
      depth: HUD.depth,
      interactive: false,
    });

    this.buildDots();
  }

  buildDots() {
    // Measure the whole row (dots + group separators) so it centres exactly: a
    // fixed left x drifts as soon as a dot count or gap changes.
    const separators = Math.floor((TOTAL_ROUNDS - 1) / HUD.dotGroupEvery);
    const rowW =
      (TOTAL_ROUNDS - 1) * HUD.dotGapPx + separators * (HUD.dotDividerW + HUD.dotGapPx);

    let x = HUD.readoutX - rowW / 2;
    const y = HUD.y + HUD.dotsYOffset;
    this.dots = [];

    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      if (i > 0 && i % HUD.dotGroupEvery === 0) {
        this.add
          .rectangle(
            x + HUD.dotDividerW / 2,
            y,
            HUD.dotDividerW,
            HUD.dotDividerH,
            HUD.dotDividerColor,
            HUD.dotDividerAlpha
          )
          .setDepth(HUD.depth);
        x += HUD.dotDividerW + HUD.dotGapPx;
      }

      this.dots.push(
        this.add
          .circle(x + HUD.dotRadius, y, HUD.dotRadius, HUD.dotDoneColor)
          .setDepth(HUD.depth)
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

  requestHome() {
    this.voice?.stop();
    this.game.events.emit('whichnumber-home');
  }

  // ---------------------------------------------------------------------------
  // OLLIE — the octopus and its bubble.
  // ---------------------------------------------------------------------------
  buildOllie() {
    const cx = this.scale.width / 2;

    // A two-ring spotlight, so it reads as a character on a stage rather than a
    // sprite dropped onto a gradient. The outer ring is wider and fainter,
    // which is what gives the light a soft edge instead of a hard disc.
    //
    // Both are KEPT as references: they brighten while a voice line is playing,
    // which is the "Ollie is talking" cue (see setOllieSpeaking).
    this.ollieHaloOuter = this.add
      .circle(cx, OLLIE.y, OLLIE.haloRadius * OLLIE.haloOuterScale, OLLIE.haloColor, OLLIE.haloOuterAlpha)
      .setDepth(OLLIE.depth - 2);
    this.ollieHalo = this.add
      .circle(cx, OLLIE.y, OLLIE.haloRadius, OLLIE.haloColor, OLLIE.haloAlpha)
      .setDepth(OLLIE.depth - 1);

    // THE OCTOPUS IS ONE SPRITE, DISTORTED — never split.
    //
    // An earlier version cut the art into head and arms frames and animated them
    // separately. That cannot work on a flat PNG: any rotation or scale
    // difference between the halves opens a visible seam and the character
    // appears to come apart.
    //
    // Instead the sprite is transformed about a pivot ABOVE its centre. Rotation
    // about that point hardly moves the head (near the pivot) while the
    // tentacles, twice as far from it, travel twice as far — so the lower half
    // reads as swinging and drifting on its own, and there is nothing that can
    // detach.
    const h = this.textures.get(OLLIE.imageKey).source[0].height;

    // THE SCALE IS COMPUTED FROM THE ART HEIGHT. displayHeight is not used: it
    // writes a scale that the idle tweens then overwrite, which is what used to
    // snap the sprite back to its native size.
    this.ollieBaseScale = OLLIE.imageHeight / h;

    // setOrigin both positions the sprite AND sets the point it rotates and
    // scales about, which is exactly what the distortion needs.
    this.ollie = this.add
      .image(cx, OLLIE.y, OLLIE.imageKey)
      .setOrigin(0.5, OLLIE.pivotFrac)
      .setScale(this.ollieBaseScale)
      .setDepth(OLLIE.depth);

    this.startOllieIdle();

    // TAPPING OLLIE REPLAYS THE QUESTION. A dedicated pad rather than making the
    // image interactive: the sprite is rotated and scaled by the idle tweens, so
    // its hit area would move with them and a child would be chasing it.
    const padW = this.ollie.displayWidth * OLLIE.tapPadScale;
    const padH = this.ollie.displayHeight * OLLIE.tapPadScale;
    this.ollieTapPad = this.add
      .rectangle(cx, OLLIE.y, padW, padH, 0x000000, 0)
      .setDepth(OLLIE.depth + 2)
      .setInteractive({ useHandCursor: true });
    this.ollieTapPad.on('pointerup', () => this.replayPrompt());

    this.bubbleBg = this.add.graphics().setDepth(OLLIE.depth);
    this.bubbleParts = this.add.container(0, 0).setDepth(OLLIE.depth + 1);
  }

  /**
   * ANIMATES the halo while Ollie is speaking.
   *
   * Driven by the VOICE PLAYER, not by a per-round timer, so it is exactly as
   * long as the audio: it starts when the first clip of a line begins and stops
   * when the queue drains, when a line is cancelled (answering mid-prompt), or
   * when a clip fails to load. It also covers the result, wrong and completion
   * lines, because "is Ollie talking" is the question the cue answers.
   *
   * Two beats, deliberately:
   *   1. a short FADE UP to the bright, warm state, so the change is noticed
   *   2. then a continuous PULSE between the bright value and a slightly
   *      dimmer floor, so the glow breathes with the voice for as long as the
   *      line runs
   *
   * A static brighter disc was easy to miss next to Ollie's own idle motion.
   */
  setOllieSpeaking(speaking) {
    if (!this.ollieHalo || !this.ollieHaloOuter) return;

    [this.ollieHalo, this.ollieHaloOuter].forEach((h) => this.tweens.killTweensOf(h));

    if (!speaking) {
      // Back to rest: fade from wherever the pulse left the alpha, then settle.
      this.tweens.add({
        targets: this.ollieHalo,
        alpha: OLLIE.haloAlpha,
        duration: OLLIE.speakHaloFadeMs,
        ease: 'Sine.easeInOut',
      });
      this.tweens.add({
        targets: this.ollieHaloOuter,
        alpha: OLLIE.haloOuterAlpha,
        duration: OLLIE.speakHaloFadeMs,
        ease: 'Sine.easeInOut',
      });

      // The colour returns to neutral at the same time. A tint can only darken,
      // so this is a fill-style change, which is why the halo is a Circle and
      // not an Image.
      this.ollieHalo.setFillStyle(OLLIE.haloColor, 1);
      return;
    }

    // ---- SPEAKING ----
    this.ollieHalo.setFillStyle(OLLIE.speakHaloColor, 1);

    // Beat 1: rise to the bright state.
    this.tweens.add({
      targets: this.ollieHalo,
      alpha: OLLIE.speakHaloAlpha,
      duration: OLLIE.speakHaloFadeMs,
      ease: 'Sine.easeInOut',
    });
    this.tweens.add({
      targets: this.ollieHaloOuter,
      alpha: OLLIE.speakHaloOuterAlpha,
      duration: OLLIE.speakHaloFadeMs,
      ease: 'Sine.easeInOut',
    });

    // Beat 2: the pulse, started AFTER the rise so the first breath is not
    // swallowed by the fade. `from` seeds it at the bright value so it dims
    // out of the fade rather than jumping.
    this.time.delayedCall(OLLIE.speakHaloFadeMs, () => {
      // Guard: the line may already have ended while the fade was running.
      if (!this.voice?.isSpeaking()) return;

      this.tweens.add({
        targets: this.ollieHalo,
        alpha: { from: OLLIE.speakHaloAlpha, to: OLLIE.speakPulseAlpha },
        duration: OLLIE.speakPulseMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      this.tweens.add({
        targets: this.ollieHaloOuter,
        alpha: { from: OLLIE.speakHaloOuterAlpha, to: OLLIE.speakPulseOuterAlpha },
        duration: OLLIE.speakPulseMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    });
  }

  /**
   * Replays the current question. Bound to a tap on Ollie.
   *
   * Only in 'playing': during the correct-answer window the child is watching
   * the confirmation, and re-asking the question under it would be confusing.
   */
  replayPrompt() {
    if (this.phase !== 'playing') return;
    this.voice?.speakPrompt(this.round);
  }

  /**
   * The idle animation — ONE sprite, three overlapping distortions.
   *
   * The whole image is rotated about OLLIE.pivotFrac (above its centre), so the
   * head barely moves while the tentacles swing noticeably further. On top of
   * that a squash/stretch breathes and a slow horizontal drift keeps it from
   * repeating. Each runs on its OWN period, so the loops never line up and the
   * character never looks like it is ticking through a canned cycle.
   *
   * All of it is transform-only, so the artwork is never cut or separated.
   */
  startOllieIdle() {
    this.tweens.killTweensOf(this.ollie);

    this.ollie
      .setAngle(0)
      .setX(this.scale.width / 2)
      .setY(OLLIE.y)
      .setScale(this.ollieBaseScale);

    // ROTATION about the raised pivot. This is the tentacle "swing": the head,
    // being close to the pivot, moves a little; the arms move a lot.
    this.tweens.add({
      targets: this.ollie,
      angle: OLLIE.bobDeg,
      duration: OLLIE.bobMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // VERTICAL bob, a separate tween so it is not locked to the rotation.
    this.tweens.add({
      targets: this.ollie,
      y: OLLIE.y - OLLIE.bobPx,
      duration: OLLIE.bobMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // SQUASH / STRETCH. MULTIPLIES the base scale — a bare `scale: 1.05` would
    // reset the sprite to its native size on the tween's first frame. The two
    // axes move oppositely, which is what reads as a soft body.
    this.tweens.add({
      targets: this.ollie,
      scaleX: this.ollieBaseScale * OLLIE.breatheScaleX,
      scaleY: this.ollieBaseScale * OLLIE.breatheScaleY,
      duration: OLLIE.breatheMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // SIDEWAYS drift, on a fourth period again.
    this.tweens.add({
      targets: this.ollie,
      x: this.scale.width / 2 + OLLIE.swayPx,
      duration: OLLIE.swayMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  shakeOllie() {
    this.tweens.killTweensOf(this.ollie);
    this.ollie.setX(this.scale.width / 2).setY(OLLIE.y);

    this.tweens.add({
      targets: this.ollie,
      angle: { from: -OLLIE.shakeDeg, to: OLLIE.shakeDeg },
      duration: OLLIE.shakeMs / 4,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      onComplete: () => this.startOllieIdle(),
    });
  }

  /**
   * Draws the bubble around the ALREADY-LAID-OUT parts.
   *
   * `innerW`/`innerH` are passed in rather than read from getBounds(): Phaser's
   * bounds include glyph padding and descender space, which made the drawn box
   * measurably wider than the text it was centring. Using the measured layout
   * width is what keeps the sentence dead-centre inside the pill.
   */
  layoutBubble(innerW, innerH) {
    const w = Math.max(innerW, 1);
    const h = Math.max(innerH, 1);

    const bubbleW = clamp(w + OLLIE.bubblePaddingX * 2, OLLIE.bubbleMinW, OLLIE.bubbleMaxW);
    const bubbleH = h + OLLIE.bubblePaddingY * 2;
    const cx = this.scale.width / 2;

    // The parts are laid out starting at 0 in the container, so the container
    // is placed at the left edge of the centred group.
    this.bubbleParts.setPosition(cx - w / 2, OLLIE.bubbleY);

    this.bubbleBg.clear();
    this.bubbleBg.fillStyle(OLLIE.bubbleColor, 1);
    this.bubbleBg.fillRoundedRect(
      cx - bubbleW / 2,
      OLLIE.bubbleY - bubbleH / 2,
      bubbleW,
      bubbleH,
      OLLIE.bubbleRadius
    );

    // The tail: a triangle on the bubble's top edge pointing up at the octopus,
    // so the bubble reads as something he said.
    const top = OLLIE.bubbleY - bubbleH / 2 + 1;
    this.bubbleBg.fillTriangle(
      cx - OLLIE.tailW / 2,
      top,
      cx + OLLIE.tailW / 2,
      top,
      cx,
      top - OLLIE.tailH
    );
  }

  setBubblePrompt(round) {
    const parts = getPromptParts(round);
    const wrap = OLLIE.bubbleMaxW - OLLIE.textWrapInset;

    // All three parts share origin (0, 0.5) and sit at y=0, so they measure and
    // draw on one baseline and the container's origin is the sentence's vertical
    // centre.
    const before = this.add
      .text(0, 0, parts.before, {
        fontSize: OLLIE.textSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: OLLIE.textColor,
      })
      .setOrigin(0, 0.5);

    // Only the keyword is coloured, which is why the sentence is three Text
    // objects laid out on one baseline rather than one rich-text string.
    const keyword = this.add
      .text(0, 0, parts.keyword, {
        fontSize: OLLIE.textSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: OLLIE.keywordColor,
      })
      .setOrigin(0, 0.5);

    const after = this.add
      .text(0, 0, parts.after, {
        fontSize: OLLIE.textSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: OLLIE.textColor,
        wordWrap: { width: wrap },
      })
      .setOrigin(0, 0.5);

    keyword.x = before.width + OLLIE.partGapPx;
    after.x = keyword.x + keyword.width + OLLIE.partGapPx;

    this.bubbleParts.removeAll(true);
    this.bubbleParts.add([before, keyword, after]);

    // Measured from the laid-out parts, so the box hugs the sentence exactly.
    const innerW = after.x + after.width;
    const innerH = Math.max(before.height, keyword.height, after.height);
    this.layoutBubble(innerW, innerH);
  }

  setBubbleWrong() {
    const text = this.add
      .text(0, 0, OLLIE.wrongText, {
        fontSize: OLLIE.textSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: OLLIE.wrongTextColor,
      })
      .setOrigin(0, 0.5);

    this.bubbleParts.removeAll(true);
    this.bubbleParts.add(text);
    this.layoutBubble(text.width, text.height);
  }

  // ---------------------------------------------------------------------------
  // SLIDER — the 1..10 row. NO DRAGGING.
  //
  // Five numbers are on screen at a time. One tap-zone rectangle covers the
  // whole row and splits it into thirds:
  //
  //   left third   → step one number lower
  //   middle third → select the number nearest the tap
  //   right third  → step one number higher
  //
  // The arrows and the numbers are only visual cues; the whole third responds,
  // so a child aiming roughly at the edge of the row always hits it.
  //
  // Because there is no free scrolling, there is no inertia, no snapping and no
  // gesture state — a step is one short tween of one scroll value.
  // ---------------------------------------------------------------------------
  buildSlider() {
    const bandW = SLIDER.tileWidth * WINDOW_SIZE;
    this.bandW = bandW;
    this.bandLeft = SLIDER.centerX - bandW / 2;
    this.bandRight = this.bandLeft + bandW;
    // Screen x of number 1's slot centre at scrollX 0. Slots run left to right
    // from the band's left edge, so number 1 is half a slot in.
    this.tileOriginX = this.bandLeft + SLIDER.tileWidth / 2;
    this.scrollX = 0;

    this.buildBandPane();
    this.buildStripTexture();
    this.buildHighlight();
    this.buildArrows();
    this.buildTapZones();
  }

  // The static furniture: glow, dark glass pane and the lit frame.
  buildBandPane() {
    const { bandLeft, bandW } = this;
    const h = SLIDER.tileHeight;
    const top = SLIDER.bandCenterY - h / 2;

    const glow = this.add.graphics().setDepth(SLIDER.depth);
    for (let i = SLIDER.bandGlowSteps; i >= 1; i -= 1) {
      const spread = (SLIDER.bandGlowSpreadPx / SLIDER.bandGlowSteps) * i;
      glow.fillStyle(SLIDER.bandGlowColor, SLIDER.bandGlowAlpha / i);
      glow.fillRoundedRect(
        bandLeft - spread,
        top - spread,
        bandW + spread * 2,
        h + spread * 2,
        SLIDER.bandRadius + spread
      );
    }

    const pane = this.add.graphics().setDepth(SLIDER.depth + 1);
    pane.fillStyle(SLIDER.bandColor, SLIDER.bandAlpha);
    pane.fillRoundedRect(bandLeft, top, bandW, h, SLIDER.bandRadius);

    // The lit frame sits ABOVE the numbers so the window edges stay crisp.
    this.bandFrame = this.add.graphics().setDepth(SLIDER.depth + 5);
    this.bandFrame.lineStyle(SLIDER.bandBorderW, SLIDER.bandBorderColor, SLIDER.bandBorderAlpha);
    this.bandFrame.strokeRoundedRect(bandLeft, top, bandW, h, SLIDER.bandRadius);
  }

  /**
   * THE NUMBER ROW IS BAKED INTO A RENDER TEXTURE — the only hard clip that
   * works on WebGL in this build.
   *
   * GeometryMask has no preRenderWebGL, so a mask silently does nothing and the
   * numbers painted straight across the screen. The earlier fix (hide each tile
   * once its rect crossed the edge) clipped correctly but made numbers POP in
   * and out at the edges, because a tile went from "visible" to "hidden" at a
   * single boundary.
   *
   * A RenderTexture clips to its own bounds natively: the ten static number
   * chips are drawn into a texture the exact size of the window, and scrolling
   * just moves a crop across it. Numbers therefore slide under the edges the way
   * CSS overflow-hidden behaves — no popping, no fade, no per-frame per-tile
   * work.
   */
  buildStripTexture() {
    this.stripW = (MAX_NUM - MIN_NUM + 1) * SLIDER.tileWidth;
    this.stripH = SLIDER.tileHeight;

    // The Image is created ONCE; only its texture is redrawn when the round's
    // reference number changes (see drawStripTexture).
    this.windowImage = this.add
      .image(SLIDER.centerX, SLIDER.bandCenterY, 'whichnumber-strip')
      .setOrigin(0.5)
      .setDepth(SLIDER.depth + 3)
      .setVisible(false);

    this.drawStripTexture();
  }

  /**
   * Redraws the number row for the CURRENT round's reference number.
   *
   * BAKED WITH THE 2D CANVAS API, not a RenderTexture. A RenderTexture only
   * BUFFERS draw() commands and flushes them on its own render pass, so while it
   * was hidden (as it must be — it is the source, not the display) nothing was
   * ever drawn and the whole row came out blank.
   *
   * Drawing into a canvas texture is synchronous, renderer-independent, and
   * leaves an ordinary texture an Image can display. Crop on an IMAGE works on
   * WebGL (unlike crop on a Text object), which is what makes the fixed-window
   * scroll possible.
   *
   * It is redrawn per round because the reference number's subtle highlight is
   * baked in here — that is what lets it be clipped by the window. The old 📍 pin
   * was a live overlay on top of the row, so it could never be clipped and hung
   * outside the band.
   */
  drawStripTexture() {
    const W = this.stripW;
    const h = this.stripH;
    const half = SLIDER.tileWidth / 2;
    const cy = h / 2;
    const key = 'whichnumber-strip';

    // One texture, redrawn in place. createCanvas() only on the first pass;
    // afterwards the existing canvas is cleared and repainted.
    let tex = this.textures.exists(key) ? this.textures.get(key) : null;
    if (!tex || !tex.getContext) {
      tex = this.textures.createCanvas(key, W, h);
    }
    const ctx = tex.getContext();

    ctx.clearRect(0, 0, W, h);
    const numFont = `bold ${SLIDER.numFontSize} Fredoka, sans-serif`;

    // 1. THE REFERENCE NUMBER'S QUIET CUE, drawn FIRST so the number sits on it.
    //    Deliberately a faint translucent disc plus a thin ring — nowhere near
    //    the solid yellow of the selected number.
    const refX = (this.round.reference - MIN_NUM) * SLIDER.tileWidth + half;
    const refR = SLIDER.numSize / 2 + SLIDER.refDiscInflatePx;

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(refX, cy, refR, 0, Math.PI * 2);
    ctx.fillStyle = this.hexToRgba(SLIDER.refDiscColor, SLIDER.refDiscAlpha);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(refX, cy, refR, 0, Math.PI * 2);
    ctx.lineWidth = SLIDER.refRingWidth;
    ctx.strokeStyle = this.hexToRgba(SLIDER.refRingColor, SLIDER.refRingAlpha);
    ctx.stroke();

    // 2. THE TEN NUMBERS, at the dim alpha — the SELECTED one is the live
    //    highlight chip drawn over this row, so every number baked here is a
    //    non-selected number by definition.
    ctx.globalAlpha = SLIDER.dimAlpha;

    for (let n = MIN_NUM; n <= MAX_NUM; n += 1) {
      const x = (n - MIN_NUM) * SLIDER.tileWidth + half;

      ctx.beginPath();
      ctx.arc(x, cy, SLIDER.numSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = this.hexToRgba(SLIDER.numBg, SLIDER.numBgAlpha);
      ctx.fill();

      ctx.font = numFont;
      ctx.fillStyle = SLIDER.numColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(n), x, cy);
    }

    ctx.globalAlpha = 1;
    tex.refresh();

    // Re-point the image at the texture (a fresh canvas needs this) and crop it
    // to one band's worth.
    this.windowImage.setTexture(key).setVisible(true);
    this.windowImage.setCrop(0, 0, this.bandW, h);
    this.positionStrip();
  }

  // Canvas wants CSS colours, while the tuning file uses Phaser ints for the
  // shapes elsewhere — this is the one conversion point.
  hexToRgba(color, alpha) {
    const c = Phaser.Display.Color.IntegerToColor(color);
    return `rgba(${c.red}, ${c.green}, ${c.blue}, ${alpha})`;
  }

  /**
   * Puts the cropped slice exactly ON the band.
   *
   * The crop selects texture pixels [scrollX, scrollX + bandW]. Phaser draws
   * those at (image.x - stripW/2 + scrollX), so solving for the band's left edge:
   *
   *     image.x = bandLeft + stripW/2 - scrollX
   *
   * Without the `- scrollX` term the numbers slide around outside the box, which
   * is exactly the "doesn't clip, shows weirdly" symptom.
   */
  positionStrip() {
    if (!this.windowImage) return;
    this.windowImage.x = this.bandLeft + this.stripW / 2 - this.scrollX;
  }


  /**
   * THE SELECTED NUMBER — one chip that sits on whichever number is selected.
   *
   * Holding the numeral AND its spelling on a single moving object is what
   * guarantees exactly one number is ever spelled, and keeps the highlight on
   * the number the child actually moved to even at the ends of the range (where
   * 1, 2, 9 and 10 all ride an end slot rather than the middle one).
   */
  buildHighlight() {
    const container = this.add.container(0, SLIDER.bandCenterY).setDepth(SLIDER.depth + 4);

    const shadow = this.add.circle(
      0,
      SLIDER.numHighlightShadowDrop,
      SLIDER.numHighlightSize / 2,
      SLIDER.numHighlightShadow,
      SLIDER.numHighlightShadowAlpha
    );

    const disc = this.add.circle(0, 0, SLIDER.numHighlightSize / 2, SLIDER.numHighlightTop, 1);

    const wordBg = this.add.graphics();
    const word = this.add
      .text(0, SLIDER.wordYOffset, '', {
        fontSize: SLIDER.wordFontSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: SLIDER.wordHighlightColor,
      })
      .setOrigin(0.5);

    const numeral = this.add
      .text(0, 0, String(MIN_NUM), {
        fontSize: SLIDER.numHighlightFontSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: SLIDER.numHighlightColor,
      })
      .setOrigin(0.5);

    container.add([shadow, disc, wordBg, word, numeral]);
    this.highlight = { container, shadow, disc, word, wordBg, numeral };

    // A gentle continuous breath on the disc, so the eye is drawn to the
    // selection. It tweens the DISC, not the container, so it cannot fight the
    // pop that runs on the container when the selection changes.
    this.tweens.add({
      targets: disc,
      scale: SLIDER.highlightPulseScale,
      duration: SLIDER.highlightPulseMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  buildArrows() {
    const y = SLIDER.bandCenterY;
    const offset = SLIDER.arrowRadius + SLIDER.arrowGapPx;
    this.arrowLeft = this.buildArrow(this.bandLeft - offset, y, -1);
    this.arrowRight = this.buildArrow(this.bandRight + offset, y, 1);
    this.refreshArrowStates(false);
  }

  buildArrow(x, y, direction) {
    const container = this.add.container(x, y).setDepth(SLIDER.depth + 2);

    const disc = this.add.circle(0, 0, SLIDER.arrowRadius, SLIDER.arrowBg, SLIDER.arrowBgAlpha);

    // A painted chevron rather than a ◀/▶ glyph: emoji-font metrics vary enough
    // across school devices that drawing the triangle is the only way it lands
    // the same shape everywhere.
    const chevron = this.add.graphics();
    const w = SLIDER.chevronW;
    const h = SLIDER.chevronH;
    chevron.fillStyle(Phaser.Display.Color.HexStringToColor(SLIDER.arrowText).color, 1);
    if (direction < 0) {
      chevron.fillTriangle(w / 2, -h / 2, w / 2, h / 2, -w / 2, 0);
    } else {
      chevron.fillTriangle(-w / 2, -h / 2, -w / 2, h / 2, w / 2, 0);
    }

    container.add([disc, chevron]);

    return { container, disc, direction };
  }

  // Dims the arrow that would step past either end of 1..10.
  refreshArrowStates(animate = true) {
    [
      [this.arrowLeft, this.highlighted <= MIN_NUM],
      [this.arrowRight, this.highlighted >= MAX_NUM],
    ].forEach(([arrow, disabled]) => {
      if (!arrow) return;
      const alpha = disabled ? SLIDER.arrowDisabledAlpha : 1;

      if (!animate) {
        arrow.container.setAlpha(alpha);
        return;
      }
      this.tweens.add({ targets: arrow.container, alpha, duration: SLIDER.arrowFadeMs });
    });
  }

  /**
   * THE STEP TRIGGERS.
   *
   * Two EDGE RAILS — one hugging the left edge of the screen, one the right —
   * NOT parts of the band. Each spans the band's full height plus vertical
   * padding, and the full width of the margin between the screen edge and the
   * band. A tap on the rail steps one number; the band and the numbers inside
   * it are completely inert.
   *
   * This is the "doesn't have to be accurate" requirement done properly: the
   * target is an ~80x280px rectangle pinned to the edge of the screen, so a
   * child reaches for the side of the tablet, not for a specific spot inside
   * the numbers.
   */
  buildTapZones() {
    const height = SLIDER.tileHeight + SLIDER.railPadY * 2;

    // The rails span from each screen edge to the band edge. bandLeft/bandRight
    // already account for the band being centred, so this is exactly the free
    // margin — and it never extends INTO the band.
    const left = this.add
      .rectangle(
        this.bandLeft / 2,
        SLIDER.bandCenterY,
        this.bandLeft,
        height,
        0x000000,
        0
      )
      .setDepth(SLIDER.depth + 10)
      .setInteractive({ useHandCursor: true });

    const right = this.add
      .rectangle(
        this.bandRight + (this.scale.width - this.bandRight) / 2,
        SLIDER.bandCenterY,
        this.scale.width - this.bandRight,
        height,
        0x000000,
        0
      )
      .setDepth(SLIDER.depth + 10)
      .setInteractive({ useHandCursor: true });

    left.on('pointerup', () => {
      if (this.phase === 'playing') this.step(-1);
    });
    right.on('pointerup', () => {
      if (this.phase === 'playing') this.step(1);
    });
  }

  // One step up or down the range. Clamped, so the ends simply stop.
  step(direction) {
    const next = clamp(this.highlighted + direction, MIN_NUM, MAX_NUM);
    if (next === this.highlighted) return;
    this.setHighlighted(next);
  }

  // Where tile `n` currently sits on SCREEN, given the row's scroll offset.
  tileScreenX(n) {
    return this.tileOriginX + (n - MIN_NUM) * SLIDER.tileWidth - this.scrollX;
  }

  // The scroll offset that brings number `value` into view.
  //
  // THE WINDOW CLAMPS AT THE ENDS, exactly like the React original: 1 and 2
  // cannot sit in the middle slot without running the band past the left edge,
  // so they ride the first two slots and 9 and 10 ride the last two. This is
  // getWindowStart() (pinned by levels.test.js), so there is no second set of
  // window arithmetic to drift.
  scrollXFor(value) {
    return (getWindowStart(value) - MIN_NUM) * SLIDER.tileWidth;
  }

  maxScrollX() {
    return (MAX_NUM - WINDOW_SIZE) * SLIDER.tileWidth;
  }

  /**
   * Moves the window for the current `scrollX`.
   *
   * The rows are baked into a RenderTexture, so "scrolling" is just moving the
   * CROP across the texture. There is no per-tile position, alpha or visibility
   * work — one setCrop call, plus repositioning the two live overlays (the
   * highlight chip and the reference marker). This is what makes the row slide
   * under the edges instead of popping.
   */
  updateSliderTiles() {
    if (this.windowImage) {
      // The crop selects which slice is DRAWN; positionStrip() then places that
      // slice on the band. Together they are the scroll, so both must move.
      this.windowImage.setCrop(this.scrollX, 0, this.bandW, SLIDER.tileHeight);
      this.positionStrip();
    }
    this.positionHighlight();
  }

  positionHighlight() {
    if (!this.highlight) return;
    this.highlight.container.x = this.tileScreenX(this.highlighted);
    this.highlight.container.y = SLIDER.bandCenterY;
  }


  // Writes the numeral and the spelling above it. Called only when the SELECTION
  // changes — never per frame.
  refreshHighlightWord() {
    if (!this.highlight) return;
    const { word, wordBg, numeral } = this.highlight;

    numeral.setText(String(this.highlighted));

    // ONLY THE SELECTED NUMBER IS EVER SPELLED.
    word.setText(NUMBER_WORDS[this.highlighted]);

    const w = word.width + SLIDER.wordPaddingX * 2;
    const h = word.height + SLIDER.wordPaddingY * 2;

    wordBg.clear();
    wordBg.fillStyle(SLIDER.wordHighlightBg, 1);
    wordBg.fillRoundedRect(-w / 2, SLIDER.wordYOffset - h / 2, w, h, SLIDER.wordRadius);
  }

  // Rebuild the row for a round: jump the scroll, re-spell the highlight, and
  // reposition the marker. The baked numbers never change.
  refreshTiles() {
    // Redraw the baked row FIRST: the reference number changed, and its quiet
    // highlight is part of the texture.
    this.drawStripTexture();
    this.updateSliderTiles();
    this.refreshHighlightWord();
  }

  popHighlight() {
    if (!this.highlight) return;
    const c = this.highlight.container;
    this.tweens.killTweensOf(c);
    c.setScale(1);
    this.tweens.add({
      targets: c,
      scale: 1.12,
      duration: 120,
      yoyo: true,
      ease: 'Back.easeOut',
      onComplete: () => c.setScale(1),
    });
  }

  // Slides the row to the slot for the current selection.
  slideStrip(animate) {
    const target = this.scrollXFor(this.highlighted);
    this.stopStripTween();

    if (!animate) {
      this.scrollX = target;
      this.updateSliderTiles();
      return;
    }

    this.stripTween = this.tweens.addCounter({
      from: this.scrollX,
      to: target,
      duration: SLIDER.stepMs,
      ease: SLIDER.stepEase,
      onUpdate: (tween) => {
        this.scrollX = tween.getValue();
        this.updateSliderTiles();
      },
      onComplete: () => {
        this.scrollX = target;
        this.stripTween = null;
        this.updateSliderTiles();
      },
    });
  }

  stopStripTween() {
    if (!this.stripTween) return;
    this.stripTween.stop();
    this.stripTween = null;
  }

  setHighlighted(value) {
    if (value === this.highlighted) return;
    this.highlighted = value;

    // The word changes on the LOGICAL selection; the row then slides (which
    // moves the crop, the chip and the marker together), and the pop lands with
    // the new number already centred.
    this.refreshHighlightWord();
    this.slideStrip(true);
    this.refreshArrowStates();
    this.popHighlight();
    this.playTapSound();
  }

  playTapSound() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.tapKey)) return;
    this.sound.play(SFX.tapKey, { volume: SFX.tapVolume });
  }

  // ---------------------------------------------------------------------------
  // ANSWERS — three spelled pills, rebuilt each round.
  // ---------------------------------------------------------------------------
  buildAnswerRow() {
    // The soft glow behind the whole row, drawn once and sized from the widest
    // the row may get, so it never needs redrawing when the words change length.
    const glow = this.add.graphics().setDepth(ANSWERS.depth - 1);
    for (let i = ANSWERS.glowSteps; i >= 1; i -= 1) {
      const spread = (ANSWERS.glowSpreadPx / ANSWERS.glowSteps) * i;
      glow.fillStyle(ANSWERS.glowColor, ANSWERS.glowAlpha / i);
      glow.fillRoundedRect(
        this.scale.width / 2 - ANSWERS.maxRowW / 2 - spread,
        ANSWERS.y - 48 - spread,
        ANSWERS.maxRowW + spread * 2,
        96 + spread * 2,
        60
      );
    }

    this.answerPills = [];
  }

  rebuildAnswers(round) {
    this.answerPills.forEach((pill) => pill.container.destroy(true));
    this.answerPills = [];

    const theme = HUD.levelThemes[getBlockIndex(this.roundIndex)];

    // Measure every label first: the row is centred on its real width, so a
    // longer word ("three") never pushes the trio off-centre.
    const measured = round.options.map((option) => {
      const label = `${theme.emoji} ${option.word}`;
      const probe = this.add
        .text(0, 0, label, {
          fontSize: ANSWERS.fontSize,
          fontFamily: FONT,
          fontStyle: 'bold',
        })
        .setVisible(false);

      const m = {
        option,
        label,
        width: probe.width + ANSWERS.paddingX * 2,
        height: probe.height + ANSWERS.paddingY * 2,
      };
      probe.destroy();
      return m;
    });

    const totalW =
      measured.reduce((sum, m) => sum + m.width, 0) + ANSWERS.gapPx * (measured.length - 1);

    // If the tuned font would overflow the canvas, shrink every pill by the same
    // factor rather than letting one run off the edge.
    const fit = Math.min(1, ANSWERS.maxRowW / totalW);
    let x = this.scale.width / 2 - (totalW * fit) / 2;

    measured.forEach((m) => {
      const pillW = m.width * fit;
      const pillH = m.height * fit;
      const cx = x + pillW / 2;
      x += pillW + ANSWERS.gapPx;

      // Top-level (not nested in a parent layer): nested containers are a known
      // source of misaligned hit-testing, and the pill's depth must now be set
      // here rather than inherited from the removed answerLayer.
      const container = this.add.container(cx, ANSWERS.y).setDepth(ANSWERS.depth);

      // THE CLICK TARGET IS ITS OWN RECTANGLE, sized to the capsule and centred
      // on it. Making the CONTAINER interactive meant Phaser had to derive a hit
      // shape for a Container it cannot measure, and the result did not line up
      // with what was drawn. A plain Rectangle is measurable, so its hit area is
      // exactly its own bounds — the visual and the target cannot disagree.
      const hitH = pillH + ANSWERS.shadowDrop;
      const hit = this.add
        .rectangle(0, ANSWERS.shadowDrop / 2, pillW, hitH, 0x000000, 0)
        .setInteractive({ useHandCursor: true });

      // Graphics rather than Rectangle: a fully rounded capsule is the whole
      // point, and Phaser's Rectangle only does square corners.
      const shadow = this.add.graphics();
      const bg = this.add.graphics();
      // A ring used for the correct-answer pulse; hidden until then.
      const ring = this.add.circle(0, 0, pillH / 2, CORRECT.ringColor, 0);

      const label = this.add
        .text(0, 0, m.label, {
          fontSize: ANSWERS.fontSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: ANSWERS.textColor,
        })
        .setOrigin(0.5)
        .setScale(fit);

      container.add([hit, shadow, ring, bg, label]);

      const pill = {
        container,
        hit,
        bg,
        shadow,
        label,
        ring,
        option: m.option,
        homeX: cx,
        pillW,
        pillH,
      };
      this.drawPill(pill, theme.pillBg, ANSWERS.borderColor, ANSWERS.textColor);

      // Bind on the HIT RECT, not the container — the rect is what is
      // interactive, and its coordinates are already the capsule's.
      hit.on('pointerup', () => {
        container.setScale(1);
        this.handleAnswer(pill);
      });
      hit.on('pointerdown', () => {
        if (this.phase === 'playing') container.setScale(0.97);
      });
      hit.on('pointerout', () => container.setScale(1));

      this.answerPills.push(pill);
    });
  }

  /**
   * Paints one answer pill's shadow, fill, outline and label colour.
   *
   * Every state (default / wrong / correct / reset) goes through this, so the
   * geometry is defined once and a state change can never leave a stale corner
   * radius or outline behind.
   */
  drawPill(pill, fillColor, borderColor, textColor) {
    const { pillW, pillH } = pill;
    const r = Math.min(pillH / 2, ANSWERS.radiusMax);

    pill.shadow.clear();
    pill.shadow.fillStyle(ANSWERS.borderColor, ANSWERS.shadowAlpha);
    pill.shadow.fillRoundedRect(-pillW / 2, -pillH / 2 + ANSWERS.shadowDrop, pillW, pillH, r);

    pill.bg.clear();
    pill.bg.fillStyle(fillColor, 1);
    pill.bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, r);
    pill.bg.lineStyle(ANSWERS.borderWidth, borderColor, 1);
    pill.bg.strokeRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, r);

    pill.label.setColor(textColor);
  }

  markPillWrong(pill) {
    this.drawPill(pill, ANSWERS.wrongBg, ANSWERS.wrongBorderColor, ANSWERS.wrongTextColor);
    pill.container.setScale(1);

    this.tweens.add({
      targets: pill.container,
      x: { from: pill.homeX - ANSWERS.shakePx, to: pill.homeX + ANSWERS.shakePx },
      duration: ANSWERS.shakeMs / 4,
      yoyo: true,
      repeat: 1,
      onComplete: () => pill.container.setX(pill.homeX),
    });
  }

  resetPills() {
    const theme = HUD.levelThemes[getBlockIndex(this.roundIndex)];
    this.answerPills.forEach((pill) => {
      pill.container.setX(pill.homeX).setAngle(0).setAlpha(1).setScale(1);
      pill.ring.setAlpha(0).setScale(1);
      this.drawPill(pill, theme.pillBg, ANSWERS.borderColor, ANSWERS.textColor);
    });
  }

  // Marks the right pill green and pulses a ring out of it, so the tap has a
  // visible consequence before the round advances on its own.
  markPillCorrect(pill) {
    this.drawPill(
      pill,
      ANSWERS.correctBg,
      ANSWERS.correctBorderColor,
      ANSWERS.correctTextColor
    );

    this.answerPills.forEach((other) => {
      if (other !== pill) other.container.setAlpha(ANSWERS.dimAlpha);
    });

    pill.ring.setAlpha(0.8).setScale(CORRECT.ringScaleFrom);
    this.tweens.add({
      targets: pill.ring,
      scale: CORRECT.ringScaleTo,
      alpha: 0,
      duration: CORRECT.ringMs,
      ease: 'Cubic.easeOut',
    });

    this.tweens.add({
      targets: pill.container,
      scale: 1.06,
      duration: 140,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }

  // ---------------------------------------------------------------------------
  // WRONG-ANSWER VIGNETTE — a soft red wash over the whole canvas.
  // ---------------------------------------------------------------------------
  buildVignette() {
    this.vignette = this.add
      .rectangle(
        this.scale.width / 2,
        this.scale.height / 2,
        this.scale.width,
        this.scale.height,
        FEEDBACK.vignetteColor,
        FEEDBACK.vignetteAlpha
      )
      .setDepth(FEEDBACK.vignetteDepth)
      .setAlpha(0);
  }

  flashVignette() {
    this.tweens.killTweensOf(this.vignette);
    this.vignette.setAlpha(FEEDBACK.vignetteAlpha);
    this.tweens.add({
      targets: this.vignette,
      alpha: 0,
      duration: FEEDBACK.vignetteMs,
      ease: 'Sine.easeOut',
    });
  }

  // ---------------------------------------------------------------------------
  // ROUND FLOW
  // ---------------------------------------------------------------------------
  refreshRound(speak) {
    this.phase = 'playing';
    this.hasErred = false;
    this.answered = false;

    const blockIndex = getBlockIndex(this.roundIndex);
    const theme = HUD.levelThemes[blockIndex];

    this.roundText.setText(HUD.roundTemplate(this.roundIndex + 1, TOTAL_ROUNDS));
    this.levelPill.setText(theme.label);
    this.levelPill.setBg(theme.pillBg);
    this.levelPill.setTextColor(theme.pillText);

    // Start the round on the reference number, instantly: a slide on every round
    // change would read as the board being shaken rather than as the child
    // having moved it.
    this.setBubblePrompt(this.round);
    this.highlighted = this.round.reference;
    this.scrollX = this.scrollXFor(this.round.reference);
    this.refreshTiles();
    this.refreshArrowStates(false);
    this.refreshDots();
    this.rebuildAnswers(this.round);

    if (speak) this.voice?.speakPrompt(this.round);
  }

  /**
   * A correct answer rolls straight into the next round — THERE IS NO "Next
   * round" PANEL. The pill turns green, a ring pulses out, the sentence is
   * spoken and some confetti falls; after `CORRECT.advanceMs` the next round
   * builds on its own.
   *
   * That is one fewer tap AND one fewer decision for the child, and it means the
   * game cannot stall waiting on a button they did not realise they had to press.
   */
  handleAnswer(pill) {
    if (this.phase !== 'playing' || this.answered) return;

    if (pill.option.value === this.round.correct) {
      this.answered = true;
      this.phase = 'correct';

      // The star is always awarded (the round WAS completed); the streak only
      // grows if this was the first attempt, which is what `hasErred` tracks.
      this.stars += 1;
      this.streak = this.hasErred ? 0 : this.streak + 1;
      this.peakStreak = Math.max(this.peakStreak, this.streak);

      this.markPillCorrect(pill);
      this.voice?.speakResult(this.round);
      this.burstConfetti(CORRECT.confettiCount);

      this.time.delayedCall(CORRECT.advanceMs, () => this.nextRound());
      return;
    }

    // Wrong: tally it, reset the streak, show the pill in red for a beat, then
    // let the child try again. The round is never lost.
    this.hasErred = true;
    this.mistakes += 1;
    this.streak = 0;

    this.markPillWrong(pill);
    this.setBubbleWrong();
    this.shakeOllie();
    this.flashVignette();
    this.voice?.speakWrong();

    this.time.delayedCall(FEEDBACK.wrongHoldMs, () => {
      if (this.phase !== 'playing') return;
      this.resetPills();
      this.setBubblePrompt(this.round);
    });
  }

  nextRound() {
    const next = this.roundIndex + 1;
    if (next >= TOTAL_ROUNDS) {
      this.finishRun();
      return;
    }

    this.roundIndex = next;
    this.round = generateRound(next, this.plan[next], this.round.reference);
    this.refreshRound(true);
  }

  restartRun() {
    this.clearOverlays();
    this.scene.restart();
  }

  finishRun() {
    this.phase = 'complete';
    this.roundText.setText(HUD.roundTemplate(TOTAL_ROUNDS, TOTAL_ROUNDS));

    this.voice?.speakCompletion();
    // Emitted once, here: Game.jsx turns it into logPlaySession. `game` there
    // must equal the registry's progressKey ('game3').
    this.game.events.emit('whichnumber-complete', {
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

    // The play surfaces are HIDDEN rather than destroyed: `scene.restart()` is
    // what rebuilds them for Play again, and a hidden object costs nothing while
    // the card is up.
    // The halos and the tap pad go with Ollie: a pad left live behind the card
    // would still swallow taps aimed at the Play again button.
    [
      this.windowImage,
      this.bubbleBg,
      this.bubbleParts,
      this.ollie,
      this.ollieHalo,
      this.ollieHaloOuter,
      this.vignette,
    ]
      .filter(Boolean)
      .forEach((obj) => obj.setVisible(false));

    this.ollieTapPad?.disableInteractive();
    this.setOllieSpeaking(false);
    this.answerPills.forEach((pill) => pill.container.setVisible(false));
    this.highlight?.container.setVisible(false);
    this.arrowLeft?.container.setVisible(false);
    this.arrowRight?.container.setVisible(false);
    this.bandFrame?.setVisible(false);

    const cx = this.scale.width / 2;
    const panel = this.add.container(cx, COMPLETE.panelY);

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
          align: 'center',
        })
        .setOrigin(0.5)
    );

    // The meter again, in the dark-on-white style.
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

    const fillW = COMPLETE.meterW * clamp(this.stars / TOTAL_ROUNDS, 0, 1);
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

    this.popIn(panel, COMPLETE);
    this.completePanel = this.add.container(0, 0, [panel]).setDepth(COMPLETE.depth);
  }

  clearOverlays() {
    // Immediate, not animated: this runs on the way into `scene.restart()`,
    // where a tween would be cancelled mid-flight by the rebuild anyway.
    this.completePanel?.destroy(true);
    this.completePanel = null;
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

  /**
   * A gradient "goal" button — the Play again / Back home family.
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
  // CONFETTI — a short burst. Uses the shared baked piece textures and plain
  // tweens, which is the cheap option for old school tablets.
  // ---------------------------------------------------------------------------
  burstConfetti(count) {
    const dotKey = makeConfettiTexture(this);
    const squareKey = makeConfettiSquareTexture(this);
    const { width: W, height: H } = this.scale;

    // START ABOVE THE CANVAS. Every piece is released off the top edge (a
    // negative y) with a little vertical spread, so the burst falls IN from
    // above the screen instead of materialising part-way down it.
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
        // Duration is measured from higher up now, so the fall is a touch longer
        // to keep the same apparent speed.
        duration: Phaser.Math.Between(CONFETTI.fallMinMs, CONFETTI.fallMaxMs),
        ease: 'Quad.easeIn',
        onComplete: () => piece.destroy(),
      });
    }
  }
}
