// GameScene.js
// Making & Splitting Groups (Captain Nova's Cargo Split) — the one and only
// scene.
//
// A pile of cargo sits in the Cargo Bay. The child splits it between the Red and
// Blue rockets, taps Check, and the round is either celebrated or gently
// corrected. Ten rounds in three phases: 3 free-split, 2 even-split, 5
// target-split.
//
// TWO DELIBERATE DEPARTURES FROM THE REACT ORIGINAL, and nothing else:
//
//   TAP-TO-MOVE INSTEAD OF DRAG-AND-DROP
//   ------------------------------------
//   The React version used @dnd-kit, which is DOM-only. Rather than rebuild the
//   gesture on the canvas, every piece is a large plain tap target:
//
//     tap a loose piece in the bay  -> it flies to the next rocket with room
//     tap a rocket                  -> it takes a loose piece into THAT rocket
//     tap a piece inside a rocket   -> it flies back to the bay
//
//   That is the project's standing rule for K1 input: a drag carries inertia,
//   snapping, overshoot and gesture state, and a four-year-old cannot diagnose a
//   lost drag. A tap that misses does nothing, which is recoverable; a drag that
//   misses puts the piece in the wrong rocket, which is not. The round logic and
//   the state machine are IDENTICAL to the React version — only the input is
//   simpler.
//
//   NO SPEECH SYNTHESIS
//   -------------------
//   The React version spoke every prompt. TTS is never used in these Phaser
//   games, so the same sentences are now READ on the mission card. The wording
//   is unchanged.
//
// Everything visual comes from ./tuning.js — there are no inline magic numbers
// below. Reading order, top to bottom on the shared 720x1080 canvas:
//
//   HUD      round readout + phase dots (centre) · mute (right)
//   title    "Captain Nova's Cargo Split"
//   nova     astronaut + the white mission card
//   scale    the seesaw (half rounds only)
//   bay      Cargo Bay: its count and the loose pieces
//   rockets  Red | Blue: count, goal badge, the pieces each is holding
//   helper   1..5 number row (target rounds only)
//   action   feedback toast + "Check my split!"
//
// One scene, no level select: an internal `roundIndex` 0..9 and a `phase` of
// 'playing' -> 'success' -> next round (or 'complete' after round 10).
import * as Phaser from 'phaser';
import BaseScene from '@/phaser/BaseScene';
import { ensureBgMusic, addMuteButton, isMuted } from '@/phaser/common/audioState';
import {
  makeConfettiSquareTexture,
  makeConfettiTexture,
} from '@/phaser/common/sceneAssets';
import { FIRE, fireFrameKey } from '@/games/making-splitting-groups/assets';
import {
  playSequence,
  promptSequence,
  speakCount,
  stopVoice,
} from '@/games/making-splitting-groups/voice';
import {
  NUMBER_WORDS,
  TOTAL_ROUNDS,
  clamp,
  countAt,
  evaluateSplit,
  feedbackMessage,
  generateRound,
  missionLines,
  splitSummary,
  successEmoji,
  successHeadline,
} from '@/games/making-splitting-groups/levels';
import {
  ACTION,
  ASTEROID,
  BACKGROUND_COLOR,
  BAY,
  CARD,
  COMPLETE,
  CONFETTI,
  DRIFTERS,
  DROP,
  HELPER,
  HUD,
  NOVA,
  PIECE,
  ROCKETS,
  SCALE,
  SFX,
  SKY,
  START,
  STARS,
  SUCCESS,
} from '@/games/making-splitting-groups/tuning';

const FONT = 'Fredoka, sans-serif';

// Canvas clear colour for Game.jsx, so the single frame before the sky paints is
// not a bare canvas.
export { BACKGROUND_COLOR };

// The three places a piece can be. 'pool' is the cargo bay.
const POOL = 'pool';
const LEFT = 'left';
const RIGHT = 'right';

export default class GameScene extends BaseScene {
  constructor(config = {}) {
    super('GameScene');
    // The name only dresses the completion card. It is captured here because a
    // scene has no React context; scene.restart() reuses this same instance, so
    // the value survives a replay.
    this.playerName = config.playerName || 'Captain';
  }

  create() {
    // scene.restart() re-runs create() on the SAME instance, so every piece of
    // run state is re-initialised here rather than in the constructor —
    // otherwise "Play again" would inherit the first run's round and stars.
    this.roundIndex = 0;
    this.stars = 0;
    this.streak = 0;
    this.peakStreak = 0;
    this.mistakes = 0;
    this.hasErred = false;
    this.phase = 'playing';
    this.startTime = this.time.now;

    this.selectedNumber = null;
    this.completePanel = null;
    this.successPanel = null;
    this.toastTimer = null;

    // DRAG STATE. `dragSession` is the in-flight clone: { id, clone, from } or
    // null. `dropTarget` is whichever zone the finger is currently over.
    this.dragSession = null;
    this.dropTarget = null;
    // Set for a moment after a drag resolves, so the pointerup that Phaser
    // dispatches to everything under the finger cannot ALSO fire a tap or a
    // rocket-drop handler and apply the move twice.
    this.pointerLockUntil = 0;

    // A press must travel this far before Phaser calls it a drag. Below the
    // threshold the gesture stays a TAP, so both inputs keep working from the
    // same hit rect.
    this.input.dragDistanceThreshold = PIECE.dragThresholdPx;

    // Live objects, rebuilt per round. At most five pieces, so destroying and
    // rebuilding them is cheap and removes any chance of a stale location.
    this.pieceViews = {};

    this.buildBackdrop();
    this.buildHud();
    // NO buildTitle(). The "Captain Nova's Cargo Split" row is gone — it restated
    // the game the child had just tapped, and its removal is what paid for the
    // longer rockets below.
    this.buildNova();
    this.buildScale();

    this.buildBay();
    this.buildRockets();
    this.buildHelper();
    this.buildAction();

    ensureBgMusic(this, SFX.bgMusicVolume);

    // Round 1 is built here so the very first frame is fully populated — but the
    // board is COVERED by the start screen until Play is pressed.
    this.startRound(generateRound(0, null), false);

    this.buildStartScreen();

    // A spoken count must not keep talking after the child has left the game or
    // after a restart mid-sentence. This tears down only the SCENE's own audio:
    // the 'making-splitting-groups-home' listener belongs to Game.jsx and has to
    // survive a restart, or the Home button would be dead on every replay.
    this.events.once('shutdown', () => {
      stopVoice();
      this.stopIntroVoice();
    });
  }

  // ---------------------------------------------------------------------------
  // START SCREEN — the guide art, the Play button and the intro narration.
  //
  // It covers the board rather than delaying the board's construction: round 1 is
  // already built underneath, so pressing Play reveals an INSTANT, fully populated
  // screen instead of a second loading pause.
  // ---------------------------------------------------------------------------
  buildStartScreen() {
    const { width: W, height: H } = this.scale;

    this.startScreen = this.add.container(0, 0).setDepth(START.depth);

    // The guide art is 2:3 — the canvas ratio — so it covers the screen exactly.
    // A `setDisplaySize` to the canvas is therefore a true cover with no bars.
    const guide = this.add
      .image(W / 2, H / 2, 'startGuide')
      .setDisplaySize(W, H)
      .setOrigin(0.5);

    // A dim scrim behind the button, so it stays legible over whatever the art has
    // at that point. Kept subtle: the guide is the point, not the button.
    const scrim = this.add
      .rectangle(W / 2, H * START.buttonYFrac, W, H * 0.22, 0x000000, 0.28)
      .setOrigin(0.5);

    // PLAY, sized by WIDTH so the 2.75:1 art keeps its shape.
    const btnW = START.buttonWidth;
    const btnH = btnW / (550 / 200);
    const playY = H * START.buttonYFrac;

    this.startPlayButton = this.add
      .image(W / 2, playY, 'playButton')
      .setDisplaySize(btnW, btnH)
      .setOrigin(0.5)
      // The hit area is the IMAGE's own bounds — an Image is measurable, unlike a
      // Graphics or a Container, so this needs no manual size.
      .setInteractive({ useHandCursor: true });

    this.startPlayButton.on('pointerup', () => this.startGame());

    // A slow breathing pulse so it reads as live. Applied to the CONTAINER'S child
    // via a scale tween; the hit area scales with the image, which is fine because
    // it never shrinks below the drawn size.
    this.startPulse = this.tweens.add({
      targets: this.startPlayButton,
      scaleX: this.startPlayButton.scaleX * START.pulseScale,
      scaleY: this.startPlayButton.scaleY * START.pulseScale,
      duration: START.pulseMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.startScreen.add([guide, scrim, this.startPlayButton]);

    // THE INTRO NARRATION. Its own Sound (not the shared voice handle) because it
    // must be cut by Play, and it is the only thing playing before the game starts.
    if (!isMuted() && this.cache.audio.exists('introVoice')) {
      this.introSound = this.sound.add('introVoice', { volume: SFX.introVolume });
      this.introSound.play();
    }

    // The board beneath is live, so its pieces must not respond while covered.
    this.setBoardInteractive(false);
  }

  /**
   * Play pressed: cut the narration, reveal the board, let it be played.
   *
   * The fade is on the CONTAINER, so the art, scrim and button go together and the
   * fully-built round is simply uncovered beneath.
   */
  startGame() {
    if (this.started) return;
    this.started = true;

    this.stopIntroVoice();

    this.startPulse?.remove(false);
    this.startScreen?.setAlpha(1);
    this.tweens.add({
      targets: this.startScreen,
      alpha: 0,
      duration: START.fadeOutMs,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.startScreen?.setVisible(false);
        this.startScreen?.destroy(true);
        this.startScreen = null;
        this.startPlayButton = null;
      },
    });

    this.setBoardInteractive(true);

    // Now that the board is visible, say what this round is asking for.
    this.time.delayedCall(START.fadeOutMs, () => this.startPrompt());
  }

  stopIntroVoice() {
    if (!this.introSound) return;
    try {
      this.introSound.stop();
      this.introSound.destroy();
    } catch {
      // Already torn down (scene shutdown).
    }
    this.introSound = null;
  }

  /**
   * Gates every play surface's input at once.
   *
   * Called with `false` while the start screen covers the board and `true` when it
   * lifts. Every interactive object the board owns is registered here, so a new
   * one added later is gated by adding it to this list rather than by remembering
   * to disable it separately.
   */
  setBoardInteractive(enabled) {
    const targets = [
      ...Object.values(this.pieceViews).map((v) => v.hit),
      ...Object.values(this.rocketViews).map((v) => v.hit),
      // THE BUTTON'S CHILD `hit` RECT, not the Container.
      //
      // `buildGradientButton` returns a CONTAINER whose interactivity lives on a
      // child rectangle (exposed as `hitRect`). Calling `setInteractive(...)` on a
      // Container builds an input record with a hit AREA but no hit-area CALLBACK,
      // and Phaser then throws `input.hitAreaCallback is not a function` from its
      // hit test — on every pointer move, which kills the whole board.
      this.checkButton?.hitRect,
      this.novaHit,
    ].filter(Boolean);

    targets.forEach((obj) => {
      // Toggle the EXISTING input record's flag rather than calling
      // setInteractive/disableInteractive again. Both of those rebuild state, and
      // rebuilding is what lost the hit-area/callback pairing in the first place.
      if (obj.input) obj.input.enabled = enabled;
    });
  }

  // ---------------------------------------------------------------------------
  // BACKDROP — the night sky. Decorative only, behind every play surface.
  // ---------------------------------------------------------------------------
  buildBackdrop() {
    const { width: W, height: H } = this.scale;

    // Two stacked gradient rects, because fillGradientStyle blends only one
    // pair of colours. Painted at the LOWEST depth so everything sits above it.
    const midY = H * SKY.midStop;
    const sky = this.add.graphics().setDepth(-40);
    sky.fillGradientStyle(SKY.top, SKY.top, SKY.mid, SKY.mid, 1);
    sky.fillRect(0, 0, W, midY);
    sky.fillGradientStyle(SKY.mid, SKY.mid, SKY.bottom, SKY.bottom, 1);
    sky.fillRect(0, midY, W, H - midY);

    this.buildStars();
    this.buildDrifters();
    this.buildAsteroids();
  }

  buildStars() {
    const { width: W, height: H } = this.scale;

    // A SCROLLING FIELD, NOT FALLING OBJECTS.
    //
    // The previous approach gave each star its own y-tween from the top edge to the
    // bottom. That can only ever look like objects being dropped in one at a time —
    // "confetti" — because every lap begins with the star entering from off-screen
    // and nothing occupies the space it left.
    //
    // Instead each star owns a SCROLL PHASE (0..1) and its screen y is
    // `(phase * H) mod H`, evaluated every frame. Every star is somewhere on screen
    // at all times, wrapping instantly from the bottom edge to the top edge, so the
    // field reads as a surface moving past the camera rather than as things
    // arriving.
    //
    // Speed is a direct function of size (bigger = faster), which is the depth cue.
    // The phase is advanced in `update`, not by a tween, because the wrap needs a
    // modulo and a tween cannot express that without the reset jump that caused the
    // original bug.
    this.starField = [];

    for (let i = 0; i < STARS.count; i += 1) {
      const size = Phaser.Math.Between(STARS.sizeMin, STARS.sizeMax);

      const star = this.add
        .circle(Phaser.Math.Between(0, W), 0, size / 2, STARS.color, 1)
        .setDepth(STARS.depth)
        .setAlpha(Phaser.Math.FloatBetween(STARS.alphaMin, STARS.alphaMax));

      // Larger -> faster. `sizeT` is 0 at the smallest and 1 at the largest, and
      // the speed is interpolated between the tuned bounds.
      const sizeT = (size - STARS.sizeMin) / Math.max(1, STARS.sizeMax - STARS.sizeMin);
      const pxPerSec = Phaser.Math.Linear(STARS.speedMin, STARS.speedMax, sizeT);

      this.starField.push({
        sprite: star,
        x: star.x,
        // START AT A RANDOM PHASE, so the field is already spread top-to-bottom on
        // the very first frame. This is the part the tween version could not do.
        phase: Math.random() * H,
        // Pixels per second, straight down.
        speed: pxPerSec,
      });

      // The twinkle rides ON TOP of the scroll as a SEPARATE tween on a different
      // period: one tween cannot drive y and alpha on unrelated timings, and a
      // shared period would make the whole field pulse in step.
      const period = Phaser.Math.Between(STARS.pulseMsMin, STARS.pulseMsMax);
      this.tweens.add({
        targets: star,
        alpha: STARS.alphaMin,
        duration: period / 2,
        delay: -Math.random() * period,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  /**
   * Advances the star field. Runs every frame.
   *
   * THE MODULO IS THE WHOLE POINT. `(phase % H)` puts every star somewhere inside
   * the canvas at all times, and when one passes the bottom edge it reappears at
   * the top in the SAME frame with no interpolation gap — so the field reads as a
   * surface scrolling past rather than as objects falling in.
   *
   * `delta` is milliseconds, so `speed` is in px/second and is frame-rate
   * independent: the field moves at the same rate on a 60Hz tablet and a 120Hz one.
   */
  update(time, delta) {
    // A scene that is shutting down (results screen up, restart pending) must not
    // keep doing work.
    if (!this.starField || !this.starField.length) return;

    const H = this.scale.height;
    const dt = delta / 1000;

    for (let i = 0; i < this.starField.length; i += 1) {
      const s = this.starField[i];
      s.phase += s.speed * dt;
      if (s.phase >= H) s.phase -= H;
      s.sprite.y = s.phase;
    }
  }

  /**
   * The big scenery bodies — planet, moon, comet — FALLING top to bottom.
   *
   * They used to hover in place. A downward stream is what sells the illusion
   * that the STATIONARY play field is moving forward: the scenery rushes past
   * while the rockets, prompt and cargo hold position, so the ship reads as
   * flying rather than as sitting still with a moving backdrop.
   */
  buildDrifters() {
    const { width: W, height: H } = this.scale;

    // No index: the stagger became a per-body random scatter (see setY below), so
    // there is nothing left to stagger by position.
    DRIFTERS.list.forEach((cfg) => {
      const duration = Phaser.Math.Between(DRIFTERS.fallMinMs, DRIFTERS.fallMaxMs);

      const sprite = this.add
        .text(W * cfg.xFrac, H * DRIFTERS.yStartFrac, cfg.emoji, { fontSize: cfg.size })
        .setOrigin(0.5)
        .setAlpha(cfg.alpha)
        .setDepth(DRIFTERS.depth);

      this.tweens.add({
        targets: sprite,
        // FROM OFF-SCREEN TOP TO OFF-SCREEN BOTTOM. `yStartFrac` is negative, so
        // the body enters from above the canvas edge rather than materialising in
        // the middle of the play area.
        //
        // The delay is what separates them, not a pre-scattered start position: a
        // negative delay puts each body at a different point along this same path
        // on frame 1, so they are spread through the sky WITHOUT any of them
        // beginning mid-screen.
        y: { from: H * DRIFTERS.yStartFrac, to: H * DRIFTERS.yEndFrac },
        delay: -Phaser.Math.Between(0, duration),
        duration,
        repeat: -1,
        ease: 'Linear',
        // Each lap re-enters from above at a NEW column, so the body does not
        // retrace one vertical line forever.
        onRepeat: () => {
          sprite.y = H * DRIFTERS.yStartFrac;
          sprite.x = W * Phaser.Math.FloatBetween(0.05, 0.95);
        },
      });

      // A slow sideways sway on its own period, so the descent is not a dead
      // vertical line and the loop never visibly repeats.
      this.tweens.add({
        targets: sprite,
        x: sprite.x + DRIFTERS.swayPx,
        duration: DRIFTERS.swayMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    });
  }

  /**
   * Rocks FALLING top to bottom at a RANDOM column, re-rolled every lap.
   *
   * A downward stream is what makes the stationary play field read as travelling
   * forward. The previous version crossed left-to-right on a fixed diagonal, which
   * read as scenery sliding sideways rather than as the ship moving.
   *
   * EACH FALL IS RE-ROLLED ON REPEAT, not once at creation: a tween pinned to one
   * x would retrace the same line forever, which is visible within two laps. The
   * `onRepeat` below resets x, size and duration together, so consecutive falls
   * differ in column, depth and speed.
   */
  buildAsteroids() {
    const { width: W, height: H } = this.scale;

    for (let i = 0; i < ASTEROID.count; i += 1) {
      const rock = this.add
        .text(W * Phaser.Math.FloatBetween(ASTEROID.xMinFrac, ASTEROID.xMaxFrac), H * ASTEROID.yStartFrac, ASTEROID.emoji, {
          fontSize: ASTEROID.fontSize,
        })
        .setOrigin(0.5)
        .setAlpha(ASTEROID.alpha)
        .setDepth(ASTEROID.depth);

      // Size is randomised to fake depth: a bigger rock reads as nearer, and the
      // spread is what stops the field looking like one flat layer.
      rock.setScale(Phaser.Math.FloatBetween(ASTEROID.sizeMin, ASTEROID.sizeMax));

      // Duration is derived from size so NEARER rocks fall FASTER — the single
      // strongest depth cue available without parallax layers.
      const scale = rock.scaleX;
      const duration = Phaser.Math.Linear(
        ASTEROID.durationMaxMs,
        ASTEROID.durationMinMs,
        (scale - ASTEROID.sizeMin) / Math.max(0.001, ASTEROID.sizeMax - ASTEROID.sizeMin)
      );

      this.tweens.add({
        targets: rock,
        x: rock.x + Phaser.Math.Between(-ASTEROID.driftMaxPx, ASTEROID.driftMaxPx),
        // FROM OFF-SCREEN TOP TO OFF-SCREEN BOTTOM.
        //
        // `yStartFrac` is negative and `yEndFrac` is >1, so the rock enters from
        // above the top edge and leaves below the bottom one — it is never seen
        // appearing or vanishing in view.
        //
        // Explicit `from` here is DELIBERATE, unlike the stars: rocks are sparse
        // enough that a visible entry from off-screen is the thing that sells the
        // motion, so they all start at the same place and are separated by the
        // stagger delay below instead of being pre-scattered mid-screen.
        y: { from: H * ASTEROID.yStartFrac, to: H * ASTEROID.yEndFrac },
        // A NEGATIVE delay puts each rock at a different point along the SAME
        // path on frame 1, so they are spread through the fall without any of them
        // starting mid-screen.
        delay: -ASTEROID.staggerMs * i,
        duration,
        repeat: -1,
        ease: 'Linear',
        // NO `y` AND NO SPEED CHANGE HERE.
        //
        // Phaser fires `onRepeat` BEFORE applying its own reset, so setting `y`
        // would be overwritten anyway; the tween's recorded `from` already puts the
        // rock back off-screen top.
        //
        // Speed is also left alone: mutating `duration` mid-tween desynchronises the
        // recorded end value, and a rock that changes speed mid-fall reads as a
        // glitch rather than as depth. Only the COLUMN is re-rolled, so successive
        // falls do not retrace one line.
        onRepeat: () => {
          rock.x = W * Phaser.Math.FloatBetween(ASTEROID.xMinFrac, ASTEROID.xMaxFrac);
        },
      });

      // A slow tumble on its own tween, so rotation does not reset when the fall
      // re-rolls.
      this.tweens.add({
        targets: rock,
        angle: ASTEROID.spinDeg,
        duration: Phaser.Math.Between(ASTEROID.durationMinMs, ASTEROID.durationMaxMs) * 3,
        repeat: -1,
        ease: 'Linear',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------------
  buildHud() {
    addMuteButton(this, HUD.muteX, HUD.y, { anchor: 'center', depth: HUD.depth });

    this.roundText = this.add
      .text(HUD.readoutX, HUD.y, '', {
        fontSize: HUD.roundSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HUD.roundColor,
      })
      .setOrigin(0.5)
      .setDepth(HUD.depth);

    this.buildDots();
  }

  buildDots() {
    // A divider is drawn BEFORE each marked index, so the row is not uniformly
    // spaced — measure the whole thing so it centres exactly rather than
    // drifting as soon as a count or gap changes.
    const rowW =
      (TOTAL_ROUNDS - 1) * HUD.dotGapPx +
      HUD.dividerMarkers.length * (HUD.dividerW + HUD.dotGapPx);

    let x = HUD.readoutX - rowW / 2;
    const y = HUD.y + HUD.dotsYOffset;
    this.dots = [];

    for (let i = 0; i < TOTAL_ROUNDS; i += 1) {
      if (HUD.dividerMarkers.includes(i)) {
        this.add
          .rectangle(
            x + HUD.dividerW / 2,
            y,
            HUD.dividerW,
            HUD.dividerH,
            HUD.dividerColor,
            HUD.dividerAlpha
          )
          .setDepth(HUD.depth);
        x += HUD.dividerW + HUD.dotGapPx;
      }

      this.dots.push(
        this.add.circle(x + HUD.dotRadius, y, HUD.dotRadius, HUD.dotDoneColor).setDepth(HUD.depth)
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
    this.game.events.emit('making-splitting-groups-home');
  }

  // ---------------------------------------------------------------------------
  // NOVA + THE MISSION CARD
  // ---------------------------------------------------------------------------
  buildNova() {
    // THE OCTOPUS SPRITE, replacing the spaceman emoji.
    //
    // An Image rather than Text, so there is no ascent to clip and no setPadding
    // needed. Scaled from the ART's height and the scale is KEPT on the instance:
    // the idle tweens write `scaleX`/`scaleY`, and a bare absolute value would snap
    // the sprite back to its native 400px on the first tween frame.
    const art = this.textures.get(NOVA.imageKey);
    this.novaBaseScale = NOVA.imageHeight / art.source[0].height;

    // THE GLOW, built BEFORE the sprite so it paints underneath it. Hidden until a
    // prompt actually starts speaking (see startPromptGlow).
    this.novaGlowOuter = this.add
      .circle(NOVA.emojiX, NOVA.emojiY, NOVA.glow.radius * NOVA.glow.outerScale, NOVA.glow.color, 0)
      .setDepth(NOVA.glow.depth - 1);
    this.novaGlowInner = this.add
      .circle(NOVA.emojiX, NOVA.emojiY, NOVA.glow.radius, NOVA.glow.color, 0)
      .setDepth(NOVA.glow.depth);

    this.nova = this.add
      .image(NOVA.emojiX, NOVA.emojiY, NOVA.imageKey)
      .setOrigin(0.5)
      .setScale(this.novaBaseScale)
      .setDepth(NOVA.depth);

    // TAPPABLE — replay the round's prompt.
    //
    // The hit area is a generous square around the art, not the art's own pixels:
    // the octopus has thin arms and a child aiming at the character should not have
    // to hit them. A Rectangle is measurable, so its hit area is exactly its own
    // bounds (see the Containers landmine in the porting notes).
    this.novaHit = this.add
      .rectangle(NOVA.emojiX, NOVA.emojiY, NOVA.imageHeight, NOVA.imageHeight, 0x000000, 0)
      .setDepth(NOVA.depth + 1)
      .setInteractive({ useHandCursor: true });
    this.novaHit.on('pointerup', () => this.replayPrompt());

    this.startNovaIdle();

    // ON THE OCTOPUS, not beside it. The badge is re-positioned with the sprite in
    // `drawMissionCard` (see `positionStreakBadge`), so it rides the character as
    // it bobs and stays attached however the card's height shifts.
    // ROUNDED PILL behind the text, plus a black outline on the text.
    //
    // `backgroundColor` on a Text is always a SQUARE-cornered rect — Phaser has no
    // rounded text background — so the pill is a separate Graphics drawn to the
    // text's measured size. That is the only way to get both a rounded badge and an
    // outlined numeral.
    this.streakBadgeBg = this.add.graphics().setDepth(NOVA.depth + 1).setVisible(false);

    this.streakBadge = this.add
      .text(0, 0, '', {
        fontSize: NOVA.streakBadgeSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: '#ffffff',
        // BLACK outline, as asked. It reads against the orange pill without the
        // pill needing a border of its own.
        stroke: NOVA.streakBadgeStroke,
        strokeThickness: NOVA.streakBadgeStrokeWidth,
      })
      .setOrigin(0.5)
      // Above the pill, so the text is never clipped by it.
      .setDepth(NOVA.depth + 2)
      .setVisible(false);

    // The badge is created AFTER startNovaIdle, so that first call had nothing to
    // position. Seat it now.
    this.positionStreakBadge();

    // The card is redrawn every round, so its background Graphics and its text
    // live apart: a round change is one clear + repopulate.
    this.cardBg = this.add.graphics().setDepth(CARD.depth);
    this.cardContent = this.add.container(0, 0).setDepth(CARD.depth + 1);
  }

  /**
   * Starts this round's PROMPT, and lights the octopus while it plays.
   *
   * Called at the start of every round and again when the octopus is tapped. The
   * glow is driven by the sequence's own completion callback rather than a timer,
   * so it can never outlive the sentence it is describing — and a sequence whose
   * last clip is missing still calls it.
   */
  startPrompt() {
    // NOT BEHIND THE START SCREEN. Round 1 is built before Play is pressed, and its
    // prompt would otherwise narrate the board while the guide art is still up —
    // then be silent the moment the child can actually see it.
    if (!this.started) return;

    const steps = promptSequence(this.round);

    this.startPromptGlow();
    playSequence(this, steps, () => this.stopPromptGlow());
  }

  /** Replays the prompt from the octopus tap. Also re-lights the glow. */
  replayPrompt() {
    if (this.phase === 'complete') return;
    this.startPrompt();
  }

  /**
   * Fades the halo in and starts it breathing.
   *
   * The pulse tweens the INNER disc only, so the fade-in on both discs and the
   * breathing on one cannot fight over the same property.
   */
  startPromptGlow() {
    if (!this.novaGlowInner || !this.novaGlowOuter) return;

    const { glow } = NOVA;

    this.tweens.killTweensOf([this.novaGlowInner, this.novaGlowOuter]);
    this.novaGlowInner.setScale(1).setFillStyle(glow.color, glow.innerAlpha);
    this.novaGlowOuter.setFillStyle(glow.color, glow.outerAlpha);

    this.novaGlowInner.setVisible(true);
    this.novaGlowOuter.setVisible(true);

    this.tweens.add({
      targets: [this.novaGlowInner, this.novaGlowOuter],
      alpha: 1,
      duration: glow.fadeInMs,
      ease: 'Sine.easeOut',
    });

    // The breathing pulse, on the inner disc so the outer stays a steady soft ring.
    this.tweens.add({
      targets: this.novaGlowInner,
      scale: glow.pulseScale,
      duration: glow.pulseMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Fades the halo out and stops the pulse. */
  stopPromptGlow() {
    if (!this.novaGlowInner || !this.novaGlowOuter) return;

    const { glow } = NOVA;

    this.tweens.killTweensOf([this.novaGlowInner, this.novaGlowOuter]);
    this.tweens.add({
      targets: [this.novaGlowInner, this.novaGlowOuter],
      alpha: 0,
      duration: glow.fadeOutMs,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.novaGlowInner.setVisible(false);
        this.novaGlowOuter.setVisible(false);
        this.novaGlowInner.setScale(1);
      },
    });
  }

  /**
   * Keeps the glow glued to the sprite as it bobs.
   *
   * Called from the idle tween's update alongside the badge, because the glow is a
   * separate object and would otherwise stay at the sprite's RESTING position.
   */
  positionNovaGlow() {
    if (!this.nova) return;
    this.novaGlowInner?.setPosition(this.nova.x, this.nova.y);
    this.novaGlowOuter?.setPosition(this.nova.x, this.nova.y);
    this.novaHit?.setPosition(this.nova.x, this.nova.y);
  }

  /**
   * Puts the streak badge on the octopus's shoulder.
   *
   * Read from the SPRITE's live position, not from `NOVA.emojiX/Y`, so the badge
   * follows the character through its bob and never drifts loose. Called from
   * `startNovaIdle` (which runs after every reposition) and after the streak
   * updates.
   */
  positionStreakBadge() {
    if (!this.nova || !this.streakBadge || !this.streakBadgeBg) return;

    const x = this.nova.x + NOVA.badgeOffsetX;
    const y = this.nova.y + NOVA.badgeOffsetY;
    this.streakBadge.setPosition(x, y);

    // The pill is sized from the TEXT, so it hugs whatever the streak reads. Drawn
    // every reposition because the badge rides the bob; a 3-vertex rounded-rect is
    // cheap, and it only runs while a streak is actually showing.
    if (!this.streakBadge.visible) {
      this.streakBadgeBg.setVisible(false);
      return;
    }

    const w = this.streakBadge.width + NOVA.badgePadX * 2;
    const h = this.streakBadge.height + NOVA.badgePadY * 2;

    this.streakBadgeBg.clear();
    this.streakBadgeBg.fillStyle(NOVA.streakBadgeFill, 1);
    this.streakBadgeBg.fillRoundedRect(
      x - w / 2,
      y - h / 2,
      w,
      h,
      // A full capsule: half the height, so the ends are true semicircles.
      h / 2
    );
    this.streakBadgeBg.setVisible(true);
  }

  /**
   * Idle: a slow rock and a bob on different periods, so the loop never visibly
   * repeats. Transform-only on ONE object — it is an emoji, so there is nothing
   * to cut apart and no seam to open.
   */
  startNovaIdle() {
    if (!this.nova) return;
    this.tweens.killTweensOf(this.nova);

    // The sprite's HOME y is whatever `drawMissionCard` last set — the card's
    // midpoint — falling back to the tuned value before the first card is drawn.
    // Bobbing around `NOVA.emojiY` instead would tug the sprite back off-centre
    // every cycle, undoing the alignment.
    const homeY = this.novaMidY ?? NOVA.emojiY;

    // Reset to the STORED base scale, not 1: this is an Image now, and writing a
    // bare scale would snap it to its native 400px.
    this.nova
      .setAngle(0)
      .setX(NOVA.emojiX)
      .setY(homeY)
      .setScale(this.novaBaseScale);

    this.tweens.add({
      targets: this.nova,
      angle: NOVA.rockDeg,
      duration: NOVA.rockMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    // Re-seat the badge on the reset position before the tweens start.
    this.positionStreakBadge();

    // The BOB, and the badge follows it from this same tween's update.
    //
    // A tween cannot drive two objects from one controller, so the badge is
    // re-positioned here rather than given a matching tween of its own — two
    // separate tweens would drift out of phase the moment either was restarted.
    // (An earlier version added a SECOND bob tween to carry the callback, which
    // fought the first one and made the sprite stutter.)
    this.tweens.add({
      targets: this.nova,
      y: homeY - NOVA.bobPx,
      duration: NOVA.bobMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      // Both follow the bob from this one tween. Adding a second tween to carry a
      // callback would fight this one and make the sprite stutter.
      onUpdate: () => {
        this.positionStreakBadge();
        this.positionNovaGlow();
      },
    });

    // Seat the glow and the tap target on the reset position immediately, before
    // the first tween tick.
    this.positionNovaGlow();
  }

  shakeNova() {
    this.tweens.killTweensOf(this.nova);
    this.nova
      .setAngle(0)
      .setX(NOVA.emojiX)
      .setY(NOVA.emojiY)
      .setScale(this.novaBaseScale);

    this.tweens.add({
      targets: this.nova,
      angle: { from: -NOVA.shakeDeg, to: NOVA.shakeDeg },
      duration: NOVA.shakeMs / 4,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      onComplete: () => this.startNovaIdle(),
    });
  }

  /**
   * Draws the mission card for the CURRENT round.
   *
   * The card measures its own content and grows DOWNWARD from CARD.top, so a
   * two-line 'half' instruction makes the card taller instead of overlapping the
   * balance scale. The collision is resolved by layout, not by a per-mode offset
   * that could go stale the moment the wording changes.
   */
  drawMissionCard() {
    // THE CARD'S OWN CENTRE, NOT THE CANVAS CENTRE.
    //
    // The card runs 168..664, so its midpoint is 416 while the canvas midpoint is
    // 360 — everything centred on `cx` was therefore 56px left of the card's real
    // centre, which is why the prompt read as ragged rather than aligned.
    const cx = (CARD.left + CARD.right) / 2;
    const innerW = CARD.right - CARD.left - CARD.paddingX * 2;

    this.cardContent.removeAll(true);

    // Line 1: the quantity — spelled on target rounds, a numeral otherwise,
    // exactly as the React version did.
    const quantity =
      this.round.mode === 'target'
        ? NUMBER_WORDS[this.round.total - 1]
        : String(this.round.total);

    const headMidY = CARD.top + CARD.paddingY;

    const numeral = this.add
      .text(0, 0, quantity, {
        fontSize: CARD.numeralSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: CARD.numeralColor,
      })
      .setOrigin(0, 0);

    // Padded for the same reason as the pieces: an emoji paints taller than the
    // measured ascent, and the part above it would be clipped out of the texture.
    const cargoEmoji = this.add
      .text(0, 0, this.round.cargo.emoji, { fontSize: CARD.emojiSize })
      .setOrigin(0, 0)
      .setPadding(0, CARD.emojiPadY, 0, CARD.emojiPadY);

    const headW = numeral.width + CARD.emojiGap + cargoEmoji.width;
    const headLeft = cx - headW / 2;
    numeral.setPosition(headLeft, headMidY);
    cargoEmoji.setPosition(headLeft + numeral.width + CARD.emojiGap, headMidY);

    this.cardContent.add([numeral, cargoEmoji]);

    // The instruction, one Text per coloured segment so the rocket names keep
    // their colour. Every line is laid out on a shared top edge and centred on
    // its own measured width.
    //
    // HEAD HEIGHT is taken from the TALLER of the numeral and the (padded) cargo
    // emoji. The emoji's padding makes its Text taller than the numeral, and
    // measuring only the numeral would put the instruction underneath the glyph.
    const headH = Math.max(numeral.height, cargoEmoji.height);

    const lines = missionLines(this.round);
    let y = headMidY + headH + CARD.bodyTopGap;

    lines.forEach((segments) => {
      // MEASURE AT THE TUNED SIZE, THEN SCALE THE WHOLE LINE DOWN IF IT DOES NOT
      // FIT.
      //
      // The old code only LEFT-ALIGNED an over-wide line and let it run past the
      // card's edge — which is why "Red needs One, Blue needs Two!" spilled out of
      // both sides at 30px. Wrapping mid-segment would break the coloured words
      // apart, so instead the entire line is shrunk uniformly to fit the card's
      // inner width. A line that already fits is left at exactly the tuned size.
      const texts = segments.map((seg) =>
        this.add.text(0, 0, seg.text, {
          fontSize: CARD.bodySize,
          fontFamily: FONT,
          fontStyle: seg.bold ? 'bold' : 'normal',
          color: seg.team ? CARD.teamBright[seg.team] : CARD.bodyColor,
        })
      );

      const rawW = texts.reduce((sum, t) => sum + t.width, 0);
      const fit = Math.min(1, innerW / Math.max(1, rawW));
      const lineW = rawW * fit;
      const lineH = Math.max(...texts.map((t) => t.height)) * fit;

      // CENTRED on the card's own centre — `cx` is the canvas centre and the card
      // is symmetrical about it, so this centres on the card.
      let x = cx - lineW / 2;
      texts.forEach((t) => {
        t.setScale(fit);
        t.setPosition(x, y);
        this.cardContent.add(t);
        x += t.width * fit;
      });

      y += lineH + CARD.bodyLineGap;
    });

    const bottom = y - CARD.bodyLineGap + CARD.paddingY;
    const w = CARD.right - CARD.left;
    const h = bottom - CARD.top;

    this.cardBg.clear();
    this.cardBg.fillStyle(0x000000, CARD.shadowAlpha);
    this.cardBg.fillRoundedRect(CARD.left, CARD.top + CARD.shadowDrop, w, h, CARD.radius);
    this.cardBg.fillStyle(CARD.fill, CARD.fillAlpha);
    this.cardBg.fillRoundedRect(CARD.left, CARD.top, w, h, CARD.radius);

    // CENTRE THE OCTOPUS ON THE CARD, every round.
    //
    // The card's height depends on its content — one instruction line or two — so a
    // fixed y left the sprite sitting high against a tall card and low against a
    // short one. Re-positioning it on the card's MEASURED midpoint is what keeps
    // the two visually paired. `NOVA.emojiY` is the target only when this is off.
    this.cardBottom = bottom;
    if (this.nova) {
      const cardMidY = NOVA.centreOnCard ? CARD.top + (bottom - CARD.top) / 2 : NOVA.emojiY;
      const moved = Math.abs((this.novaMidY ?? cardMidY) - cardMidY) > 0.5;
      this.novaMidY = cardMidY;
      this.nova.setY(cardMidY);

      // RESTART THE IDLE when the home moved. The bob tween was created around the
      // PREVIOUS home, so leaving it running would immediately pull the sprite back
      // toward the old position. Restarting rebuilds it around the new midpoint.
      if (moved) this.startNovaIdle();
    }

    // The next block's y is DERIVED from the card's real bottom edge, so a taller
    // card simply pushes the scale down and nothing can overlap.
    if (this.scaleBlock) {
      this.scaleBlock.setY(Math.max(SCALE.pivotY, this.cardBottom + 12));
    }
  }

  // ---------------------------------------------------------------------------
  // BALANCE SCALE — the seesaw (half rounds only).
  //
  // The block's origin is the BEAM PIVOT, and its children are drawn relative to
  // that point, so tilting the beam is one rotation with no compensating maths.
  // ---------------------------------------------------------------------------
  buildScale() {
    this.scaleBlock = this.add.container(this.scale.width / 2, SCALE.pivotY).setDepth(SCALE.depth);

    // Static furniture: only the post running DOWN from the pivot. Nothing is
    // drawn above the beam — a decorative pivot tip there sat exactly where the
    // two-line mission card ends, and a seesaw does not need one.
    const frame = this.add.graphics();
    frame.fillStyle(SCALE.mastColor, 1);
    frame.fillRoundedRect(-SCALE.mastW / 2, 0, SCALE.mastW, SCALE.mastH, SCALE.mastW / 2);

    // The beam is its OWN container so a tilt rotates the beam and its pans only.
    this.scaleBeam = this.add.container(0, 0);
    const beam = this.add.graphics();
    beam.fillStyle(SCALE.beamColor, 1);
    beam.fillRoundedRect(-SCALE.beamW / 2, -SCALE.beamH / 2, SCALE.beamW, SCALE.beamH, SCALE.beamH / 2);

    const redPan = this.add
      .circle(-SCALE.panOffsetX, SCALE.panDropY, SCALE.panR, SCALE.redPanColor, 1)
      .setStrokeStyle(3, 0xffffff, 0.85);
    const bluePan = this.add
      .circle(SCALE.panOffsetX, SCALE.panDropY, SCALE.panR, SCALE.bluePanColor, 1)
      .setStrokeStyle(3, 0xffffff, 0.85);

    this.scaleBeam.add([beam, redPan, bluePan]);

    this.scaleCaption = this.add
      .text(0, SCALE.captionY, '', {
        fontSize: SCALE.captionSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: SCALE.captionUnbalancedColor,
      })
      .setOrigin(0.5);

    this.scaleBlock.add([frame, this.scaleBeam, this.scaleCaption]);
    this.scaleBlock.setVisible(false);
  }

  /**
   * Tilts the beam to match the CURRENT weight of the two rockets.
   *
   * This is the real-time readout: it is called from refreshDerived() after every
   * move, and from the drag preview, so the beam is always showing the weight the
   * child is looking at. Positive angle rotates clockwise in Phaser, so a heavier
   * Blue tips the right side down.
   *
   * @param {object}  [preview]            optional speculative weights
   * @param {number}  [preview.left]
   * @param {number}  [preview.right]
   */
  refreshScale(preview) {
    if (!this.scaleBlock) return;

    // SHOWN ON EVERY ROUND. The weight is useful in all three phases, not only
    // the even-split rounds (see the note in tuning.js).
    this.scaleBlock.setVisible(true);

    const left = preview?.left ?? countAt(this.round.items, LEFT);
    const right = preview?.right ?? countAt(this.round.items, RIGHT);

    // "Balanced" only means something once BOTH sides hold something: an empty
    // scale is level by arithmetic but claiming "Balanced!" at 0-0 would be a lie.
    const balanced = left === right && left > 0;

    // The tilt is a CLAMPED MULTIPLICATION — never a division that could produce
    // NaN and silently blank the beam. The clamp also stops a 5-vs-0 pile from
    // rotating the beam past a readable angle.
    const diff = clamp(right - left, -4, 4);
    const angle = balanced ? 0 : clamp(diff * SCALE.degPerUnit, -SCALE.maxTiltDeg, SCALE.maxTiltDeg);

    // NO TWEEN CHURN DURING A DRAG.
    //
    // This runs on EVERY pointer move, and it used to kill and recreate a tween
    // each time — dozens of allocations per second on exactly the gesture that has
    // to stay smooth. A PREVIEW now sets the angle directly (the finger IS the
    // easing), and only a committed move — once per piece moved — pays for a
    // tween.
    if (preview) {
      this.tweens.killTweensOf(this.scaleBeam);
      this.scaleBeam.setAngle(angle);
    } else {
      // Skip the work entirely when the angle has not actually changed: most moves
      // and every refreshDerived on an unchanged board land here.
      if (this.scaleAngle !== angle) {
        this.scaleAngle = angle;
        this.tweens.killTweensOf(this.scaleBeam);
        this.tweens.add({
          targets: this.scaleBeam,
          angle,
          duration: SCALE.tiltMs,
          ease: 'Sine.easeOut',
        });
      }
    }

    // The caption is only legible at a glance if it names the current state; in a
    // drag preview it stays quiet so it does not flicker under the finger.
    // Only touch the caption when the wording or the colour actually flips. This
    // sits on the pointer-move path, and setText/setColor each rebuild the Text's
    // texture.
    if (this.scaleBalanced !== balanced) {
      this.scaleBalanced = balanced;
      this.scaleCaption.setText(balanced ? SCALE.captionBalanced : SCALE.captionUnbalanced);
      this.scaleCaption.setColor(
        balanced ? SCALE.captionBalancedColor : SCALE.captionUnbalancedColor
      );
      this.scaleCaption.setAlpha(balanced ? 1 : SCALE.captionUnbalancedAlpha);
    }
  }

  // ---------------------------------------------------------------------------
  // CARGO BAY
  // ---------------------------------------------------------------------------
  buildBay() {
    const { left, right, top, height } = BAY;
    const w = right - left;

    const g = this.add.graphics().setDepth(BAY.depth);
    g.fillStyle(BAY.fill, BAY.fillAlpha);
    g.fillRoundedRect(left, top, w, height, BAY.radius);
    this.drawDashedBorder(g, left, top, w, height, BAY.radius);

    // The label chip sits INSIDE the panel's top-left: it costs no interior
    // space and cannot collide with whatever is above the bay.
    this.bayLabel = this.createPillButton(BAY.labelX, BAY.labelY, BAY.labelText, {
      fontSize: BAY.labelSize,
      bgColor: BAY.labelFill,
      bgAlpha: BAY.labelFillAlpha,
      textColor: BAY.labelTextColor,
      paddingX: BAY.labelPadX,
      paddingY: BAY.labelPadY,
      depth: BAY.depth + 1,
      interactive: false,
    });

    // The bay's own count, pinned to the TOP-RIGHT CORNER.
    //
    // Anchored by its RIGHT edge and vertical centre, so it grows inward as the
    // number widens instead of pushing itself out through the panel's rail. It
    // shares `countY` with the "Cargo Bay" label chip on the opposite side, which
    // makes the two read as one header row.
    this.bayCount = this.add
      .text(right - BAY.countRightInset, BAY.countY, '0', {
        fontSize: BAY.countSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: BAY.countColor,
      })
      .setOrigin(1, 0.5)
      .setDepth(BAY.depth + 1);

    this.bayEmptyText = this.add
      .text(left + w / 2, BAY.emptyY, BAY.emptyText, {
        fontSize: BAY.emptySize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: BAY.emptyColor,
      })
      .setOrigin(0.5)
      .setAlpha(BAY.emptyAlpha)
      .setDepth(BAY.depth + 1)
      .setVisible(false);

    // A tap on empty bay panel is deliberately inert: the bay is a destination,
    // not a control, so nothing should move when a child taps its background.
    this.add
      .rectangle(left + w / 2, top + height / 2, w, height, 0x000000, 0)
      .setDepth(BAY.depth)
      .setInteractive();

    this.bayGlow = this.add.graphics().setDepth(BAY.depth + 2).setVisible(false);
  }

  /**
   * Phaser has no dashed stroke, so the "you can drop things here" edge is drawn
   * as short straight segments plus four solid quarter-arcs. A dashed ARC at
   * this radius reads as visual noise; the corners are what give the panel its
   * capsule silhouette, so they stay whole.
   */
  drawDashedBorder(g, x, y, w, h, radius) {
    g.lineStyle(BAY.borderW, BAY.borderColor, BAY.borderAlpha);

    const step = BAY.dashLen + BAY.dashGapPx;
    const runDashes = (from, to, plot) => {
      for (let d = from; d < to; d += step) {
        plot(d, Math.min(to, d + BAY.dashLen));
      }
    };

    runDashes(x + radius, x + w - radius, (a, b) => {
      g.beginPath();
      g.moveTo(a, y);
      g.lineTo(b, y);
      g.strokePath();
      g.beginPath();
      g.moveTo(a, y + h);
      g.lineTo(b, y + h);
      g.strokePath();
    });

    runDashes(y + radius, y + h - radius, (a, b) => {
      g.beginPath();
      g.moveTo(x, a);
      g.lineTo(x, b);
      g.strokePath();
      g.beginPath();
      g.moveTo(x + w, a);
      g.lineTo(x + w, b);
      g.strokePath();
    });

    const corners = [
      [x + radius, y + radius, Math.PI, Math.PI * 1.5],
      [x + w - radius, y + radius, Math.PI * 1.5, Math.PI * 2],
      [x + w - radius, y + h - radius, 0, Math.PI * 0.5],
      [x + radius, y + h - radius, Math.PI * 0.5, Math.PI],
    ];
    corners.forEach(([cx, cy, a0, a1]) => {
      g.beginPath();
      g.arc(cx, cy, radius, a0, a1);
      g.strokePath();
    });
  }

  pulseBay() {
    const { left, right, top, height } = BAY;
    const w = right - left;

    this.bayGlow.clear();
    this.bayGlow.lineStyle(7, 0xfde047, 0.9);
    this.bayGlow.strokeRoundedRect(left - 3, top - 3, w + 6, height + 6, BAY.radius + 3);
    this.bayGlow.setVisible(true).setAlpha(1);

    this.tweens.killTweensOf(this.bayGlow);
    this.tweens.add({
      targets: this.bayGlow,
      alpha: 0,
      duration: BAY.pulseMs,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      onComplete: () => this.bayGlow.setVisible(false),
    });
  }

  // ---------------------------------------------------------------------------
  // ROCKETS
  // ---------------------------------------------------------------------------
  buildRockets() {
    const { width: W } = this.scale;
    const zoneW = (W - ROCKETS.leftInset - ROCKETS.rightInset - ROCKETS.gap) / 2;

    this.rocketViews = {
      [LEFT]: this.buildRocket(LEFT, ROCKETS.leftInset, zoneW),
      [RIGHT]: this.buildRocket(RIGHT, W - ROCKETS.rightInset - zoneW, zoneW),
    };
  }

  buildRocket(side, x, w) {
    const theme = ROCKETS.themes[side === LEFT ? 'red' : 'blue'];
    const { top, height } = ROCKETS;
    const art = ROCKETS.image;

    // THE ROCKET IS THE ART NOW, not a drawn shape.
    //
    // The sprite is sized by WIDTH to the zone (`widthFrac: 1`), so its drawn
    // edges line up with the tap zone exactly and both rockets are the same
    // physical size. Height then follows from the art's own aspect — the 400x400
    // source is square, so a 332-wide draw is 332 tall, which is 56 taller than
    // the 276 zone box.
    //
    // It is anchored BOTTOM-CENTRE on the zone's bottom edge, so the extra height
    // grows UPWARD into the cargo bay's air gap rather than pushing the fire and
    // the helper row off the screen. A `displayHeight` would be overwritten by the
    // press squash tween, so the scale is computed and kept.
    // THE WHOLE ART, UNCROPPED. Square art drawn at the zone's full width is also
    // 332 tall, which is exactly the zone height, so there is no overhang.
    const drawW = w * art.widthFrac;
    const artScale = drawW / art.artWidth;
    const drawH = art.artHeight * artScale;

    // Bottom edge, lifted by the tuned nudge.
    const bodyBottom = top + height - art.yOffset;

    const body = this.add
      .image(0, 0, art.keys[side === LEFT ? 'red' : 'blue'])
      .setOrigin(0.5, 1)
      .setScale(artScale);

    // The container's origin is the art's bottom-centre, so every child below is
    // positioned relative to a point that is already correct on screen.
    const container = this.add
      .container(x + w / 2, bodyBottom, [body])
      .setDepth(ROCKETS.depth);

    // NO PORTHOLE. The art has its own window, so the white circle that used to
    // sit behind the cargo is deleted — it was drawing a second one.

    // THE CARGO BOX: the art's measured cabin, SHRUNK and re-centred.
    //
    // The art is drawn whole, so the cabin maps onto it directly. What changes is
    // that the cargo box is inset by `boxInsetFrac` on every side — that is the
    // "make the box smaller" request, applied to where the emoji go rather than to
    // the rocket, which stays exactly as it is.
    const fullCabinX = -drawW / 2 + art.cabin.xFrac * drawW;
    const fullCabinY = -drawH + art.cabin.yFrac * drawH;
    const fullCabinW = art.cabin.wFrac * drawW;
    const fullCabinH = art.cabin.hFrac * drawH;

    const insetX = art.boxInsetXFrac;
    const insetY = art.boxInsetYFrac;
    const cabinX = fullCabinX + fullCabinW * insetX;
    const cabinY = fullCabinY + fullCabinH * insetY;
    const cabinW = fullCabinW * (1 - insetX * 2);
    const cabinH = fullCabinH * (1 - insetY * 2);

    const count = this.add
      .text(cabinX + cabinW / 2, cabinY + ROCKETS.countY, '0', {
        fontSize: ROCKETS.countSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: ROCKETS.countColor,
      })
      .setOrigin(0.5)
      // A thin white outline keeps the numeral readable anywhere on the art. The
      // stroke colour is set to the art's own white so it reads as a hairline
      // rather than a second shape.
      .setStroke(ROCKETS.countStrokeColor, ROCKETS.countStrokeWidth)
      // ABOVE THE CARGO PIECES. Pieces render on the scene at PIECE.depth (40),
      // while this container sits at ROCKETS.depth (22) — so without a raised
      // depth on the TEXT the numeral would be painted underneath the pile.
      .setDepth(ROCKETS.depth + 2);
    container.add(count);

    const empty = this.add
      .text(cabinX + cabinW / 2, cabinY + ROCKETS.emptyY, ROCKETS.emptyText, {
        fontSize: ROCKETS.emptySize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: ROCKETS.emptyColor,
      })
      .setOrigin(0.5)
      .setAlpha(ROCKETS.emptyAlpha);
    container.add(empty);

    // NO LABEL CHIP. The "Red Rocket" / "Blue Rocket" pills are gone — the rockets
    // are self-evidently red and blue, and the mission card already names them.
    // A null `label` keeps the `v.label.container` cleanup calls harmless.
    const label = null;

    // The goal badge (target rounds only), pinned top-right so it costs no
    // vertical space, and anchored by its corner so it cannot creep outward as
    // its number changes width.
    const goal = this.createPillButton(
      x + w - ROCKETS.goalRightInset,
      bodyBottom - drawH + ROCKETS.goalTopInset,
      '🎯',
      {
        fontSize: ROCKETS.goalSize,
        bgColor: ROCKETS.goalFill,
        bgAlpha: 1,
        textColor: ROCKETS.goalTextColor,
        paddingX: ROCKETS.goalPadX,
        paddingY: ROCKETS.goalPadY,
        anchor: 'topRight',
        depth: ROCKETS.depth + 4,
        interactive: false,
      }
    );
    goal.container.setVisible(false);

    // NO DRAWN FINS. The art has its own, so the two triangles are deleted — they
    // would have been drawn as a second, fake pair over the real ones.

    // THE FIRE — the 26-frame PNG sequence, straight out of the nozzle.
    //
    // The nozzle's measured centre is x=200 of the 400px art — exactly the middle
    // — so the flame is anchored at the art's horizontal centre with no nudge, and
    // it starts at the BOTTOM of the art (bodyBottom) rather than at the zone's
    // bottom edge, which is where the drawn body used to end.
    const thruster = this.buildThruster(x + w / 2, bodyBottom);

    // THE WHOLE ZONE IS THE TARGET — a plain rectangle the size of the rocket,
    // not the body Graphics (which has no bounds for Phaser to derive a hit area
    // from). This is what gives a child a ~330x236 tap surface instead of a
    // shape they must aim at.
    const hit = this.add
      .rectangle(x + w / 2, top + height / 2, w, height, 0x000000, 0)
      .setDepth(ROCKETS.depth + 3)
      .setInteractive({ useHandCursor: true });

    hit.on('pointerdown', () => this.onRocketPressed(side));
    hit.on('pointerup', () => this.onRocketTapped(side));

    return {
      side,
      x,
      top,
      w,
      h: height,
      theme,
      container,
      // THE CONTAINER'S RESTING CENTRE. The container is positioned at
      // `x + w/2`, NOT at `x` — `x` is the zone's LEFT edge. Anything that
      // resets the container must use this, or it snaps half a zone sideways.
      baseX: x + w / 2,
      baseY: bodyBottom,
      count,
      empty,
      goal,
      label,
      hit,
      thruster,
      ring: null,
      // The sprite's on-screen geometry, so the ring and the cargo grid can derive
      // from the ART rather than re-guessing the zone.
      bodyBottom,
      drawH,
      // CABIN IN WORLD COORDINATES. The values above are CONTAINER-LOCAL, and the
      // cargo pieces are added to the SCENE, not to this container — so reusing
      // the local numbers put every piece up and to the left of the rocket. These
      // are the same rect with the container's origin added back.
      cabinWorldX: x + w / 2 + cabinX,
      cabinWorldY: bodyBottom + cabinY,
      cabinW,
      cabinH,
    };
  }

  /**
   * The animated fire under a rocket's engine, built from the 26 PNG frames.
   *
   * WHY THE FRAMES ARE SEPARATE TEXTURES: they arrive as 26 individual files
   * (frame_0.png … frame_25.png), not as a sheet, so there is nothing to cut.
   * Each loads as its own texture under `fire-N`, and the animation is assembled
   * from that explicit list. Phaser's `generateFrameNumbers` only works on a
   * spritesheet's integer frames, which is why each frame is addressed by its
   * TEXTURE KEY instead.
   *
   * THE SCALE IS STORED AND MULTIPLIED, never written absolutely. The source art
   * is ~690px tall and is drawn at 62px, so it uses a scale of ~0.09; a bare
   * `scale: 1.06` on the breathing tween would snap it back to native size on the
   * tween's first frame. Every tween below multiplies `baseScale`.
   */
  buildThruster(cx, topY) {
    const cfg = ROCKETS.thruster;
    const y = topY + cfg.yOffset;

    // A drawn plume if the frame list is empty or nothing loaded. Without this the
    // rocket would silently lose its exhaust, which is exactly the confusion the
    // first attempt at this caused.
    const frameKeys = FIRE.frames.map((_, i) => fireFrameKey(i)).filter((k) => this.textures.exists(k));

    if (frameKeys.length === 0) {
      const flame = this.add.graphics().setDepth(ROCKETS.depth - 2);
      flame.fillStyle(0xfbbf24, 0.85);
      flame.fillTriangle(cx - 13, y, cx + 13, y, cx, y + cfg.height * 0.85);
      flame.fillStyle(0xfde68a, 0.9);
      flame.fillTriangle(cx - 7, y, cx + 7, y, cx, y + cfg.height * 0.55);
      return flame;
    }

    const sprite = this.add
      .sprite(cx, y, frameKeys[0])
      .setOrigin(0.5, cfg.originY)
      .setAlpha(cfg.alpha)
      .setDepth(ROCKETS.depth - 2);

    // THE FRAMES POINT UP; EXHAUST FLOWS DOWN. Mirrored about the sprite's TOP
    // edge (originY 0), which is the anchor sitting against the engine, so the
    // plume still hangs from the right place after the flip.
    sprite.setFlipY(cfg.flipY);

    // Scale from the ART's height, not `displayHeight` — the breathing tween
    // below writes `scale` and would otherwise override it.
    const baseScale = cfg.height / this.textures.get(frameKeys[0]).source[0].height;
    sprite.setScale(baseScale);

    // ONE animation shared by both rockets: it is the same flame, and building it
    // twice would create a duplicate key. The per-side difference comes from the
    // START DELAY, not from a second animation.
    if (!this.anims.exists(cfg.animKey)) {
      this.anims.create({
        key: cfg.animKey,
        frames: frameKeys.map((key) => ({ key })),
        frameRate: FIRE.frameRate,
        repeat: -1,
      });
    }

    // A NEGATIVE delay starts each flame mid-cycle, so the two are never
    // frame-synchronised.
    sprite.play({ key: cfg.animKey, delay: cx < this.scale.width / 2 ? cfg.startDelayRedMs : cfg.startDelayBlueMs });

    // Breathing pulse, multiplied by the stored base scale.
    this.tweens.add({
      targets: sprite,
      scaleX: baseScale * cfg.pulseTo,
      scaleY: baseScale * cfg.pulseTo,
      duration: cfg.pulseMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // A sideways flutter on its own period, so the pair never mirror in sync.
    this.tweens.add({
      targets: sprite,
      x: cx + cfg.swayPx,
      duration: cfg.swayMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    return sprite;
  }

  // A ring drawn on the rocket's edge. Used for two things: the faint DROP
  // highlight while dragging, and the solid "this rocket is exactly right" cue.
  setRocketRing(side, color, width, alpha = 1) {
    const view = this.rocketViews[side];
    if (!view) return;

    if (!view.ring) {
      view.ring = this.add
        .graphics()
        .setDepth(ROCKETS.depth + 1)
        .setPosition(view.x, view.bodyBottom - view.drawH);
    }
    view.ring.clear();
    if (color == null) return;

    // The ring follows the ART's box, not the zone's: the sprite is taller than
    // the tap zone, so a ring sized to the zone would sit inside the rocket
    // rather than around it.
    //
    // `alpha` is passed in rather than fixed at 1 — the DROP highlight is a hint,
    // not a frame, so it is deliberately faint and thin (see DROP in tuning.js).
    // The "this rocket is correct" ring stays solid.
    const tl = Math.min(ROCKETS.ringRadiusTop, view.w / 2);
    const br = Math.min(ROCKETS.ringRadiusBottom, view.w / 2);
    view.ring.lineStyle(width, color, alpha);
    view.ring.strokeRoundedRect(2, 2, view.w - 4, view.drawH - 4, {
      tl,
      tr: tl,
      bl: br,
      br,
    });
  }

  shakeRocket(side) {
    const view = this.rocketViews[side];
    if (!view) return;

    // Only the CONTAINER shakes: the hit rect and the label stay put, so the tap
    // target never moves out from under the child's finger.
    //
    // THE CENTRE, NOT `view.x`. The container is positioned at `x + w/2` (the
    // zone's middle), while `view.x` is the zone's LEFT edge. Resetting to
    // `view.x` therefore threw the right-hand rocket half a zone sideways and
    // landed it on top of the left one — which is exactly what a wrong answer
    // looked like.
    const cx = view.baseX;

    this.tweens.killTweensOf(view.container);
    view.container.setX(cx);
    this.tweens.add({
      targets: view.container,
      x: { from: cx - ROCKETS.shakePx, to: cx + ROCKETS.shakePx },
      duration: ROCKETS.shakeMs / 4,
      yoyo: true,
      repeat: 1,
      onComplete: () => view.container.setX(cx),
    });
  }

  // ---------------------------------------------------------------------------
  // PIECES
  //
  // Every piece is one rounded square with an invisible hit rect much larger than
  // the emoji inside it. A piece is never repositioned by hand: the resting
  // layout is DERIVED from the data (see pieceSlot), so the numbers on screen and
  // the items array cannot disagree.
  // ---------------------------------------------------------------------------
  buildAllPieces() {
    this.destroyPieces();
    this.round.items.forEach((item) => {
      this.pieceViews[item.id] = this.makePieceView(item);
    });
  }

  destroyPieces() {
    Object.values(this.pieceViews).forEach((view) => {
      this.tweens.killTweensOf(view.container);
      view.container.destroy(true);
    });
    this.pieceViews = {};
  }

  makePieceView(item) {
    const size = PIECE.designSize;
    const container = this.add.container(0, 0).setDepth(PIECE.depth);

    const bg = this.add.graphics();
    bg.fillStyle(PIECE.fill, PIECE.fillAlpha);
    bg.fillRoundedRect(-size / 2, -size / 2, size, size, PIECE.radius);
    bg.lineStyle(PIECE.borderW, PIECE.borderColor, PIECE.borderAlpha);
    bg.strokeRoundedRect(-size / 2, -size / 2, size, size, PIECE.radius);

    // The glyph is deliberately LARGER than the little square it sits in: the
    // emoji is the thing a child identifies ("the aliens"), so it is allowed to
    // bleed past the pill's edge rather than be shrunk to fit inside it.
    //
    // setPadding IS THE FIX FOR THE EMOJI BEING CUT OFF AT THE TOP.
    //
    // Phaser measures a Text from the font's metrics and paints it into a canvas
    // texture exactly that tall. An emoji glyph sits TALLER than the measured
    // ascent — especially the ones with falling debris or a glow above them, like
    // ☄️ and 🛸 — so the part above the ascent is outside the texture and gets
    // clipped off. Padding grows the texture box around the glyph, so the whole
    // shape is inside it. This is the same workaround the shared loader uses for
    // its bouncing emoji (see BasePreloadScene).
    const emoji = this.add
      .text(0, 0, this.round.cargo.emoji, { fontSize: PIECE.emojiSize })
      .setOrigin(0.5)
      .setPadding(0, PIECE.emojiPadY, 0, PIECE.emojiPadY);

    // THE HIT RECT IS THE REAL CONTROL, sized to the visual square. A Graphics
    // has no bounds to hit-test against, and a bare emoji Text hit box hugs the
    // glyph — neither would give a reliable tap.
    const hit = this.add.rectangle(0, 0, size, size, 0x000000, 0).setInteractive({ useHandCursor: true });

    // STOP PROPAGATION. Phaser dispatches pointerup to EVERY interactive object
    // under the pointer, not just the topmost. A piece in a rocket sits ON the
    // rocket's whole-zone target, so without this one tap would move the piece
    // back to the bay AND fire the rocket handler underneath, immediately
    // putting it straight back into the rocket.
    hit.on('pointerdown', (_pointer, _x, _y, event) => {
      // Also stop the PRESS: otherwise the rocket underneath would run its
      // squash animation every time a piece standing on it is tapped.
      event.stopPropagation();
    });
    hit.on('pointerup', (_pointer, _x, _y, event) => {
      event.stopPropagation();
      // The drag has already resolved this gesture; the pointerup that follows
      // a drop must not also be read as a tap.
      if (this.isPointerLocked()) return;
      this.onPieceTapped(item.id);
    });

    container.add([bg, emoji, hit]);
    container.setAngle(item.rotation);

    // DRAGGABLE. `setInteractive` above already created the input record, so the
    // draggable flag is set through Phaser's own API rather than a second
    // interactive config (which would replace the hit area).
    this.input.setDraggable(hit);

    // The drag lives on the HIT RECT, not the container: the container holds a
    // Graphics that has no bounds, and dragging the container would drag the
    // background square out of alignment with everything else.
    hit.on('dragstart', (pointer) => this.beginDrag(item.id, pointer));
    hit.on('drag', (pointer) => this.updateDrag(pointer));
    hit.on('dragend', (pointer) => this.endDrag(pointer));

    // `baseScale` is the piece's RESTING scale, computed from the size it should
    // be in its current home. Every tween multiplies THIS, never a bare 1 — a
    // bare scale would reset the piece to its design size on the first frame.
    return { id: item.id, container, bg, emoji, hit, baseScale: 1 };
  }

  // Where a piece rests, given its home and its index within that home. Pure
  // arithmetic from tuning values, so it is reproducible and never inferred from
  // where a tween happened to stop.
  pieceSlot(location, index) {
    if (location === POOL) {
      const { piecesPerRow, pieceSize, pieceGapX, pieceGapY, pileY } = BAY;
      const row = Math.floor(index / piecesPerRow);
      const col = index % piecesPerRow;
      const inRow = Math.min(piecesPerRow, this.round.total - row * piecesPerRow);
      const rowW = inRow * pieceSize + (inRow - 1) * pieceGapX;

      // CENTRED ON THE PANEL, both axes.
      //
      // Horizontally the row is centred on the PANEL's midline (`left + width/2`),
      // not the canvas midline — the panel is inset, so those are not the same
      // point and using the canvas centre left the pile visibly off-centre.
      //
      // Vertically `pileY` is the centre of the whole BLOCK, so a one-row and a
      // two-row pile both sit around the same line rather than the second row
      // hanging below it.
      const rowCount = Math.ceil(this.round.total / piecesPerRow);
      const blockH = rowCount * pieceSize + (rowCount - 1) * pieceGapY;
      const top = pileY - blockH / 2 + pieceSize / 2;

      const panelCx = BAY.left + (BAY.right - BAY.left) / 2;

      return {
        x: panelCx - rowW / 2 + pieceSize / 2 + col * (pieceSize + pieceGapX),
        y: top + row * (pieceSize + pieceGapY),
      };
    }

    const view = this.rocketViews[location];
    const { piecesPerRow, pieceSize, pieceGapX, pieceGapY, pileTop } = ROCKETS;
    const row = Math.floor(index / piecesPerRow);
    const col = index % piecesPerRow;
    const inRocket = countAt(this.round.items, location);
    const inRow = Math.min(piecesPerRow, inRocket - row * piecesPerRow);
    const rowW = inRow * pieceSize + (inRow - 1) * pieceGapX;

    // THE CARGO SITS INSIDE THE WHITE CABIN, not inside the tap zone. The cabin
    // was measured from the art (x 11..388, y 15..363 of the 400px source), so
    // these positions land in the white space whatever size the art is drawn at.
    //
    // THE BLOCK IS CENTRED IN THE UPPER PART OF THE CABIN, leaving a clear band
    // underneath for the count. Anchoring row 0 at a fixed offset and adding rows
    // downward pushed a 2-row pile into the count, which had been moved below it.
    //
    // WORLD coordinates — `cabinWorld*` already has the container's origin added,
    // because pieces live on the scene rather than inside the rocket container.
    // ROW 0 IS PINNED. Rows grow DOWNWARD, never upward.
    //
    // A previous version CENTRED the block inside a fixed band, which meant adding
    // a second row pulled row 0 UP — so the pile appeared to climb away from the
    // cabin's bottom instead of growing into it. Anchoring row 0 at a fixed offset
    // makes the first row sit identically whether the round has 1, 2 or 3 pieces,
    // and any extra row simply extends below it.
    const top = view.cabinWorldY + pileTop;

    return {
      x: view.cabinWorldX + view.cabinW / 2 - rowW / 2 + pieceSize / 2 + col * (pieceSize + pieceGapX),
      y: top + row * (pieceSize + pieceGapY),
    };
  }

  layoutAllPieces(animate, focusId) {
    const counters = { [POOL]: 0, [LEFT]: 0, [RIGHT]: 0 };

    this.round.items.forEach((item) => {
      const view = this.pieceViews[item.id];
      if (!view) return;

      const target = this.pieceSlot(item.location, counters[item.location]++);
      const size = item.location === POOL ? BAY.pieceSize : ROCKETS.pieceSize;
      view.baseScale = size / PIECE.designSize;

      this.tweens.killTweensOf(view.container);

      if (animate) {
        // Adopt the destination's size AT LIFT-OFF. Leaving it at the old size
        // until the piece lands makes it visibly snap on arrival, and a piece
        // that appears to grow/shrink the instant it is picked up reads as being
        // handled, which is the effect we want.
        view.container.setScale(view.baseScale);
        this.tweens.add({
          targets: view.container,
          x: target.x,
          y: target.y,
          duration: PIECE.flyMs,
          ease: 'Cubic.easeOut',
          onComplete: () => this.settlePiece(view, item.id === focusId),
        });
      } else {
        view.container.setPosition(target.x, target.y);
        view.container.setScale(view.baseScale);
      }
    });
  }

  // Lands a piece: restores its resting scale, and gives the piece the child just
  // moved a small hop so the destination reads as accepting it.
  settlePiece(view, hop) {
    if (!view?.container?.scene) return;

    view.container.setDepth(PIECE.depth);
    this.tweens.killTweensOf(view.container);
    view.container.setScale(view.baseScale);

    if (!hop) return;
    this.tweens.add({
      targets: view.container,
      scale: view.baseScale * PIECE.landScale,
      duration: PIECE.landMs / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => view.container.setScale(view.baseScale),
    });
  }

  // ---------------------------------------------------------------------------
  // DRAG AND DROP
  //
  // A COPY DRAG, deliberately: the piece the child grabbed stays on the board
  // (dimmed), and a lifted CLONE follows the finger. That one decision removes
  // every way this gesture can go wrong:
  //   • release somewhere invalid -> the clone is tweened away, nothing changed;
  //   • abandon mid-drag (a second finger, a phone call) -> same;
  //   • release over the wrong rocket -> the data never moved, so the piece is
  //     exactly where it started and the child can simply try again.
  // The clone is also what makes the dragged piece visible: it is scaled up and
  // drawn at the highest depth, so it never disappears under the finger.
  // ---------------------------------------------------------------------------

  /**
   * A press has become a DRAG.
   *
   * `pointer` is used to seed the clone's position so the piece appears under
   * the finger immediately, rather than on the first `drag` tick.
   */
  beginDrag(id, pointer) {
    if (this.phase !== 'playing' || this.dragSession) return;

    const item = this.round.items.find((it) => it.id === id);
    const view = this.pieceViews[id];
    if (!item || !view) return;

    const base = item.location === POOL ? BAY.pieceSize : ROCKETS.pieceSize;
    const liftScale = (base / PIECE.designSize) * PIECE.dragLiftScale;

    // The clone is built the same way the resting piece is, so there is no
    // second visual language for "the thing you are holding".
    const clone = this.add.container(pointer.worldX, pointer.worldY).setDepth(PIECE.liftDepth);
    const bg = this.add.graphics();
    bg.fillStyle(PIECE.fill, 0.9);
    bg.fillRoundedRect(-base / 2, -base / 2, base, base, PIECE.radius);
    bg.lineStyle(PIECE.borderW, PIECE.borderColor, 1);
    bg.strokeRoundedRect(-base / 2, -base / 2, base, base, PIECE.radius);
    const emoji = this.add
      .text(0, 0, this.round.cargo.emoji, { fontSize: PIECE.emojiSize })
      .setOrigin(0.5);
    clone.add([bg, emoji]);
    clone.setScale(liftScale);
    clone.setAngle(item.rotation);

    // The source dims and its own tweens stop, so a piece cannot be mid-hop while
    // it is also being carried.
    this.tweens.killTweensOf(view.container);
    view.container.setAlpha(PIECE.dragSourceAlpha);

    this.dragSession = { id, clone, from: item.location };
    this.playPop();
    this.updateScalePreview(id, pointer.worldX, pointer.worldY);
  }

  /** The clone follows the finger, and the scale previews the target's weight. */
  updateDrag(pointer) {
    const session = this.dragSession;
    if (!session) return;

    session.clone.x = pointer.worldX;
    session.clone.y = pointer.worldY;

    // The dropped-into zone is recomputed every move: that is what makes the
    // highlight and the weight preview real-time rather than on release.
    const target = this.zoneAt(pointer.worldX, pointer.worldY);
    if (target !== this.dropTarget) {
      this.setDropTarget(target);
    }
    this.updateScalePreview(session.id, pointer.worldX, pointer.worldY);
  }

  /**
   * Releases the drag.
   *
   * The decision is made from the CLONE's final position, not from Phaser's
   * `drop` event: `drop` needs `setInteractive({ dropZone: true })` on a zone
   * whose bounds overlap the clone, and a clone at the top depth is not a
   * registered draggable target — so asking "which zone is under this point"
   * directly is both simpler and the thing we actually mean.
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

    // A rejected drag must not leave the scale showing a tilt for a place the
    // piece did not go.
    this.refreshDerived();

    const view = this.pieceViews[session.id];

    if (!target) {
      // Nothing under the finger: the clone fades out and the piece stays put.
      this.fadeCloneAway(session.clone);
      view?.container.setAlpha(1);
      return;
    }

    // The piece is already where it was dropped — a drag onto its own zone is a
    // no-op rather than a pointless rebuild of the whole pile.
    if (target === session.from) {
      this.fadeCloneAway(session.clone);
      view?.container.setAlpha(1);
      return;
    }

    session.clone.destroy(true);
    if (view) {
      // CONTINUITY: park the real piece where the finger released it, so the
      // flight into its slot starts from the drop point. Without this the piece
      // visibly jumps back to where it was picked up and then animates from
      // there, which reads as the drop having been rejected.
      view.container.setPosition(x, y);
      view.container.setAlpha(1);
      view.container.setScale(view.baseScale * PIECE.dragLiftScale);
    }
    // `true` — this move came from a DRAG, so the rocket involved announces its new
    // count. Every other movePiece caller leaves it false and stays silent.
    this.movePiece(session.id, target, true, session.from);
  }

  /**
   * Drops an in-flight drag without applying it.
   *
   * Called when a round is torn down or the scene restarts. Without it a clone
   * and a dimmed source piece would survive into the next round — the clone is
   * at the top depth, so it would sit over the new board looking like extra
   * cargo.
   */
  cancelDrag() {
    const session = this.dragSession;
    if (!session) return;

    session.clone?.destroy(true);
    this.pieceViews[session.id]?.container.setAlpha(1);
    this.dragSession = null;
    this.dropTarget = null;
  }

  /** A rejected drag: the clone shrinks and fades where it was released. */
  fadeCloneAway(clone) {
    if (!clone?.scene) return;
    this.tweens.add({
      targets: clone,
      alpha: 0,
      scale: clone.scale * 0.7,
      duration: PIECE.landMs,
      ease: 'Sine.easeIn',
      onComplete: () => clone.destroy(true),
    });
  }

  /**
   * Which zone a point is over: 'left' | 'right' | 'pool' | null.
   *
   * The rockets are checked FIRST and each with a generous margin, because a
   * child releasing just outside the rocket body still means the rocket. The bay
   * is a real destination too (dragging a piece out of a rocket and back), so it
   * is checked second.
   */
  zoneAt(x, y) {
    const { snapMarginPx } = DROP;

    for (const side of [LEFT, RIGHT]) {
      const v = this.rocketViews[side];
      if (!v) continue;
      if (
        x >= v.x - snapMarginPx &&
        x <= v.x + v.w + snapMarginPx &&
        y >= v.top - snapMarginPx &&
        y <= v.top + v.h + snapMarginPx
      ) {
        return side;
      }
    }

    if (
      x >= BAY.left &&
      x <= BAY.right &&
      y >= BAY.top &&
      y <= BAY.top + BAY.height
    ) {
      return POOL;
    }

    return null;
  }

  /** Highlights the zone the finger is over, and clears the one it left. */
  setDropTarget(target) {
    if (target === this.dropTarget) return;

    const previous = this.dropTarget;
    this.dropTarget = target;

    if (previous === LEFT || previous === RIGHT) {
      // Falls back to the emerald "matched" ring if that side is still correct,
      // so clearing the hover never erases a real status cue.
      this.refreshDerived();
    }

    if (target === LEFT || target === RIGHT) {
      const theme = this.rocketViews[target].theme;
      this.setRocketRing(target, theme.ring, DROP.ringW, DROP.ringAlpha);
    }
  }

  /**
   * Shows, live, what the weight WOULD be if the piece landed where the finger
   * is. This is the "real time" part of the scale: the beam tips while the child
   * is still deciding, so the consequence of a drop is visible before the drop.
   *
   * Nothing in the data changes here — it is a projection passed to refreshScale.
   */
  updateScalePreview(dragId, x, y) {
    const item = this.round.items.find((it) => it.id === dragId);
    if (!item) return;

    const target = this.zoneAt(x, y);
    if (!target) {
      this.refreshScale();
      return;
    }

    // Counts as if the piece had already moved, derived from the same items list
    // every other readout uses.
    let left = countAt(this.round.items, LEFT);
    let right = countAt(this.round.items, RIGHT);
    if (item.location === LEFT) left -= 1;
    if (item.location === RIGHT) right -= 1;
    if (target === LEFT) left += 1;
    if (target === RIGHT) right += 1;

    this.refreshScale({ left, right });
  }

  /** True for a short window after a drag resolves — see pointerLockUntil. */
  isPointerLocked() {
    return this.time.now < this.pointerLockUntil;
  }

  lockPointer() {
    // Long enough to outlast the pointerup dispatch to every object under the
    // finger, short enough that the next deliberate tap is never swallowed.
    this.pointerLockUntil = this.time.now + 120;
  }

  // ---------------------------------------------------------------------------
  // INTERACTION
  // ---------------------------------------------------------------------------
  onPieceTapped(id) {
    if (this.phase !== 'playing') return;

    const item = this.round.items.find((it) => it.id === id);
    if (!item) return;

    // A TAP ON A BAY PIECE DOES NOTHING. Loading cargo must be a deliberate DRAG
    // from the bay into a rocket — a tap used to auto-place the piece into
    // whichever rocket had fewer, which let a child fill both rockets by tapping
    // without ever choosing where anything went.
    //
    // Tapping a piece INSIDE a rocket still returns it to the bay, so there is
    // always a way to undo without dragging.
    if (item.location === POOL) return;

    this.movePiece(id, POOL);
  }

  /**
   * The ONE mutation: re-home a piece, then re-derive everything that depends on
   * where the pieces are.
   *
   * Every derived readout — counts, goal matches, the scale, the empty hints — is
   * recomputed from `this.round.items` rather than patched incrementally. That is
   * what guarantees the numbers on screen and the data can never drift apart.
   */
  movePiece(id, to, speak = false, from = null) {
    this.round.items = this.round.items.map((it) => (it.id === id ? { ...it, location: to } : it));

    // MOVING CARGO ENDS THE PROMPT. The child has understood the instruction and is
    // acting on it, so the sentence must not talk over them — and whatever is said
    // next is the count, not the instruction. This also clears the glow, which is
    // tied to the sequence's completion.
    this.stopPromptGlow();
    stopVoice();

    const view = this.pieceViews[id];
    view?.container.setDepth(PIECE.liftDepth);
    this.playPop();

    // ALL pieces re-lay-out: the one that moved flies to its new slot and the
    // others close the gap. No piece's resting position is ever computed from a
    // tween's end state.
    this.layoutAllPieces(true, id);
    this.refreshDerived();

    // SPOKEN COUNT — only for DRAGS, hence the flag rather than an unconditional
    // call. A round rebuild, a Check resolution and the undo path all move pieces
    // internally, and none of those should talk.
    if (speak) this.speakMovedCount(to, from);
  }

  /**
   * Speaks the count of the rocket a drag just resolved INTO — or, when the piece
   * left a rocket for the bay, the count of the rocket it came OUT of.
   *
   * ONE ROCKET PER GESTURE, the one whose number changed in the direction the child
   * is looking at:
   *
   *   bay -> Red    speaks Red's new count
   *   Red -> bay    speaks Red's new count (it went DOWN, and Red is the only rocket
   *                 involved — staying silent would leave the child with no feedback
   *                 at all for taking cargo back off)
   *   Red -> Blue   speaks BLUE's new count ONLY. Naming Red too would describe a
   *                 half of the screen the piece has already left.
   */
  speakMovedCount(to, from) {
    if (to === LEFT || to === RIGHT) {
      speakCount(this, to, countAt(this.round.items, to));
      return;
    }

    // Destination is the bay: speak the rocket the piece came from, if any.
    if (from === LEFT || from === RIGHT) {
      speakCount(this, from, countAt(this.round.items, from));
    }
  }

  onRocketTapped(side) {
    if (this.phase !== 'playing') return;
    // The pointerup that ends a DRAG is dispatched to every object under the
    // finger, this zone included. Without the guard a drag that had already been
    // resolved would also pull a second, unrelated piece into the rocket.
    if (this.isPointerLocked()) return;

    // TAPPING A ROCKET SPEAKS ITS CURRENT COUNT.
    //
    // It no longer MOVES anything: it used to pull the next loose piece in, which —
    // together with the bay tap — meant cargo could be loaded without ever aiming
    // it at a rocket. Loading is DRAG ONLY.
    //
    // What is left is a readout: tap the rocket to hear "three red" again. That is
    // the natural gesture for a child who has lost track of a count, and it costs
    // nothing because the same sentence already plays after every drag.
    speakCount(this, side, countAt(this.round.items, side));
  }

  onRocketPressed(side) {
    if (this.phase !== 'playing') return;
    const view = this.rocketViews[side];
    if (!view) return;

    // A press squash on the BODY only, so the hit rect keeps its exact footprint
    // while the child's finger is down.
    this.tweens.killTweensOf(view.container);
    this.tweens.add({
      targets: view.container,
      scale: ROCKETS.pressScale,
      duration: ROCKETS.pressMs,
      yoyo: true,
      onComplete: () => view.container.setScale(1),
    });
  }

  // ---------------------------------------------------------------------------
  // DERIVED READOUTS
  // ---------------------------------------------------------------------------
  refreshDerived() {
    const left = countAt(this.round.items, LEFT);
    const right = countAt(this.round.items, RIGHT);
    const pool = countAt(this.round.items, POOL);

    if (this.bayCount.getData('v') !== pool) {
      this.bayCount.setData('v', pool);
      this.bayCount.setText(String(pool));
    }
    // Each setText() re-renders that Text to a canvas texture. This runs on every
    // pointer move during a drag, so writing six texts unconditionally was forcing
    // six texture rebuilds per frame for values that had not changed. Comparing
    // against the last written value makes an unchanged board free.
    const write = (obj, value) => {
      if (obj.getData('v') !== value) {
        obj.setData('v', value);
        obj.setText(String(value));
      }
    };

    this.bayEmptyText.setVisible(pool === 0);

    write(this.rocketViews[LEFT].count, left);
    write(this.rocketViews[RIGHT].count, right);
    this.rocketViews[LEFT].empty.setVisible(left === 0);
    this.rocketViews[RIGHT].empty.setVisible(right === 0);

    const isTarget = this.round.mode === 'target';

    [LEFT, RIGHT].forEach((side) => {
      const goal = side === LEFT ? this.round.targetA : this.round.targetB;
      const have = side === LEFT ? left : right;
      const view = this.rocketViews[side];

      // The goal badge is a live readout on target rounds only.
      const showGoal = isTarget && goal != null;
      view.goal.container.setVisible(showGoal);
      if (showGoal && view.goal.container.getData('v') !== goal) {
        view.goal.container.setData('v', goal);
        view.goal.setText(`🎯 ${goal}`);
      }

      // The emerald ring says "this rocket is exactly right" the moment it
      // becomes right, before Check is even tapped.
      const matched = showGoal && have === goal;
      this.setRocketRing(side, matched ? ROCKETS.matchedColor : null, ROCKETS.matchedRingW);
    });

    this.streakBadge.setVisible(this.streak >= NOVA.streakFrom);
    if (this.streak >= NOVA.streakFrom) {
      if (this.streakBadge.getData('v') !== this.streak) {
        this.streakBadge.setData('v', this.streak);
        this.streakBadge.setText(`🔥${this.streak}`);
      }
      // Re-centre after the text changes: the pill grows with a 2-digit streak, and
      // it is anchored by its CENTRE so it stays on the shoulder rather than
      // creeping outward as the number widens.
      this.positionStreakBadge();
    }

    // A live drop highlight must survive this: the drag is still in progress, and
    // rebuild() here is also what setDropTarget calls when the finger leaves a
    // rocket. So the hovered zone's ring is re-applied AFTER the matched rings,
    // and the scale is given no preview (the next drag tick supplies one).
    if (this.dropTarget === LEFT || this.dropTarget === RIGHT) {
      this.setRocketRing(
        this.dropTarget,
        this.rocketViews[this.dropTarget].theme.ring,
        DROP.ringW,
        DROP.ringAlpha
      );
    }

    this.refreshScale();
    this.updateHelper();
  }

  // ---------------------------------------------------------------------------
  // NUMBER HELPER — the 1..5 reference row (target rounds only).
  // ---------------------------------------------------------------------------
  buildHelper() {
    this.helperBlock = this.add.container(0, 0).setDepth(HELPER.depth).setVisible(false);

    this.helperHint = this.add
      .text(this.scale.width / 2, HELPER.hintY, HELPER.hintText, {
        fontSize: HELPER.hintSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HELPER.hintColor,
      })
      .setOrigin(0.5)
      .setAlpha(HELPER.hintAlpha);

    this.helperWordBg = this.add.graphics();
    this.helperWord = this.add
      .text(this.scale.width / 2, HELPER.hintY, '', {
        fontSize: HELPER.wordSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: HELPER.wordColor,
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.helperTiles = [];
    const rowW = NUMBER_WORDS.length * HELPER.tile + (NUMBER_WORDS.length - 1) * HELPER.rowGap;
    let x = this.scale.width / 2 - rowW / 2 + HELPER.tile / 2;

    NUMBER_WORDS.forEach((_, i) => {
      const tile = this.add.graphics();
      const label = this.add
        .text(x, HELPER.rowY, String(i + 1), {
          fontSize: HELPER.tileSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: HELPER.tileTextColor,
        })
        .setOrigin(0.5);

      // The Graphics paints the square; a transparent rectangle of the same size
      // is the target, so the art and the hit area cannot disagree.
      const hit = this.add
        .rectangle(x, HELPER.rowY, HELPER.tile, HELPER.tile, 0x000000, 0)
        .setInteractive({ useHandCursor: true });
      const tileX = x;
      hit.on('pointerup', () => this.selectNumber(i));

      this.helperBlock.add([tile, label, hit]);
      this.helperTiles.push({ tile, label, x: tileX });
      x += HELPER.tile + HELPER.rowGap;
    });

    // THE WORD ROW IS ADDED LAST, ON PURPOSE.
    //
    // A Phaser Container paints its children in ADD ORDER, so whatever is added
    // last is on top. The hint, the word pill and its background were added
    // BEFORE the tiles, which is why the spelled word painted UNDERNEATH them and
    // appeared wedged between the numbers.
    //
    // Adding the word layer after the tiles — not just moving the rows further
    // apart — is what guarantees the pill sits above the number row even if the
    // rows are ever brought back together or the font grows.
    this.helperBlock.add([this.helperHint, this.helperWordBg, this.helperWord]);

    this.drawHelperTiles();
  }

  drawHelperTiles() {
    const half = HELPER.tile / 2;

    this.helperTiles.forEach((entry, i) => {
      const active = this.selectedNumber === i;
      entry.tile.clear();
      entry.tile.fillStyle(active ? HELPER.tileActiveFill : HELPER.tileFill, 1);
      entry.tile.fillRoundedRect(
        entry.x - half,
        HELPER.rowY - half,
        HELPER.tile,
        HELPER.tile,
        HELPER.tileRadius
      );
      entry.label.setColor(active ? HELPER.tileTextActive : HELPER.tileTextColor);
    });
  }

  selectNumber(i) {
    this.selectedNumber = i;
    this.drawHelperTiles();
    this.playPop();
    this.updateHelper();
  }

  updateHelper() {
    const show = this.round.mode === 'target';
    this.helperBlock.setVisible(show);
    if (!show) return;

    const hasPick = this.selectedNumber !== null && this.selectedNumber !== undefined;
    this.helperHint.setVisible(!hasPick);
    this.helperWord.setVisible(hasPick);
    this.helperWordBg.clear();

    if (!hasPick) return;

    // "one" -> "One": the card capitalises what the child picked, matching the
    // React version's spelled-out style.
    const word = NUMBER_WORDS[this.selectedNumber];
    this.helperWord.setText(word);

    const w = this.helperWord.width + HELPER.wordPadX * 2;
    const h = this.helperWord.height + HELPER.wordPadY * 2;

    // The pill is centred on the word row, but its BOTTOM is clamped above the
    // tile row. Belt and braces on top of the add-order fix: a taller font, or a
    // future re-tune of rowY, still cannot grow the pill down into the numbers.
    const tileTop = HELPER.rowY - HELPER.tile / 2;
    const top = Math.min(HELPER.hintY - h / 2, tileTop - h - 6);

    this.helperWordBg.fillStyle(HELPER.wordFill, 1);
    this.helperWordBg.fillRoundedRect(
      this.helperWord.x - w / 2,
      top,
      w,
      h,
      HELPER.wordRadius
    );
    // The text follows the pill, so the two can never separate.
    this.helperWord.setY(top + h / 2);
  }

  // ---------------------------------------------------------------------------
  // ACTION — the Check button and the feedback toast above it.
  // ---------------------------------------------------------------------------
  buildAction() {
    this.checkButton = this.buildGradientButton(
      this.scale.width / 2,
      ACTION.buttonY,
      ACTION.buttonLabel,
      ACTION.buttonTop,
      ACTION.buttonBottom,
      ACTION.buttonText,
      {
        fontSize: ACTION.buttonSize,
        paddingX: ACTION.buttonPadX,
        paddingY: ACTION.buttonPadY,
        shadowDrop: ACTION.buttonShadowDrop,
        shadowAlpha: ACTION.buttonShadowAlpha,
      },
      () => this.handleCheck()
    );
    this.checkButton.setDepth(ACTION.depth);

    this.toastBg = this.add.graphics().setDepth(ACTION.depth).setVisible(false);
    this.toastText = this.add
      .text(this.scale.width / 2, ACTION.toastY, '', {
        fontSize: ACTION.toastSize,
        fontFamily: FONT,
        fontStyle: 'bold',
        color: ACTION.toastTextColor,
      })
      .setOrigin(0.5)
      .setDepth(ACTION.depth + 1)
      .setVisible(false);
  }

  showToast(message) {
    if (this.toastTimer) {
      this.toastTimer.remove(false);
      this.toastTimer = null;
    }

    this.toastText.setText(message);
    const w = this.toastText.width + ACTION.toastPadX * 2;
    const h = this.toastText.height + ACTION.toastPadY * 2;

    this.toastBg.clear();
    this.toastBg.fillStyle(ACTION.toastFill, ACTION.toastFillAlpha);
    this.toastBg.fillRoundedRect(
      this.scale.width / 2 - w / 2,
      ACTION.toastY - h / 2,
      w,
      h,
      ACTION.toastRadius
    );

    // Alpha is written ABSOLUTELY every time — never multiplied — so a second
    // toast cannot compound a previous fade to nothing.
    this.tweens.killTweensOf([this.toastBg, this.toastText]);
    this.toastBg.setVisible(true).setAlpha(0);
    this.toastText.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: [this.toastBg, this.toastText],
      alpha: 1,
      duration: ACTION.toastFadeMs,
      ease: 'Sine.easeOut',
    });

    this.toastTimer = this.time.delayedCall(ACTION.toastHoldMs, () => this.hideToast());
  }

  hideToast() {
    this.toastTimer = null;
    this.tweens.killTweensOf([this.toastBg, this.toastText]);
    this.tweens.add({
      targets: [this.toastBg, this.toastText],
      alpha: 0,
      duration: ACTION.toastFadeMs,
      onComplete: () => {
        this.toastBg.setVisible(false);
        this.toastText.setVisible(false);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // ROUND FLOW
  // ---------------------------------------------------------------------------
  startRound(round, animateIn) {
    // A round must never begin with a stale clone or highlight left over from a
    // drag that was in flight when the previous round ended.
    this.cancelDrag();

    this.round = round;
    this.phase = 'playing';
    this.hasErred = false;
    this.selectedNumber = null;

    this.roundText.setText(HUD.roundTemplate(this.roundIndex + 1, TOTAL_ROUNDS));
    this.refreshDots();

    this.drawMissionCard();
    this.drawHelperTiles();
    this.buildAllPieces();
    this.layoutAllPieces(false);
    this.refreshDerived();

    this.checkButton.setVisible(true);

    if (animateIn) {
      this.popIn(this.cardContent, { popFromScale: 0.94, popMs: 200, popEase: 'Sine.easeOut' });
    }

    // THE PROMPT, every round. Round 1 is built before the scene is visible, so it
    // is deferred one tick — otherwise the clip would start while the loading
    // scene is still on screen and finish before the child sees the board.
    this.time.delayedCall(0, () => this.startPrompt());
  }

  handleCheck() {
    if (this.phase !== 'playing') return;

    const left = countAt(this.round.items, LEFT);
    const right = countAt(this.round.items, RIGHT);
    const pool = countAt(this.round.items, POOL);

    const result = evaluateSplit({
      mode: this.round.mode,
      targetA: this.round.targetA,
      targetB: this.round.targetB,
      leftCount: left,
      rightCount: right,
      poolCount: pool,
    });

    if (result.type === 'success') {
      this.roundWon(left, right);
      return;
    }
    this.roundMissed(result);
  }

  roundWon(left, right) {
    this.phase = 'success';
    this.stars += 1;
    // The star is always awarded (the round WAS completed); the streak only grows
    // on a first attempt, which is what `hasErred` tracks.
    this.streak = this.hasErred ? 0 : this.streak + 1;
    this.peakStreak = Math.max(this.peakStreak, this.streak);

    this.playPop();
    this.burstConfetti(
      this.streak >= CONFETTI.streakForBigBurst ? CONFETTI.countStreak : CONFETTI.countRound
    );
    this.showSuccess(left, right);
  }

  roundMissed(result) {
    this.hasErred = true;
    this.mistakes += 1;
    this.streak = 0;
    this.refreshDerived();

    this.showToast(feedbackMessage(this.round, result));
    this.playWrongSound();
    this.shakeNova();

    // The shake targets are the ones the React version picked: the bay when cargo
    // is still loose, the wrong sides otherwise.
    if (result.type === 'incomplete') {
      this.pulseBay();
      return;
    }
    if (result.type === 'empty-side') {
      if (countAt(this.round.items, LEFT) === 0) this.shakeRocket(LEFT);
      if (countAt(this.round.items, RIGHT) === 0) this.shakeRocket(RIGHT);
      return;
    }
    this.shakeRocket(LEFT);
    this.shakeRocket(RIGHT);
  }

  nextRound() {
    const next = this.roundIndex + 1;
    if (next >= TOTAL_ROUNDS) {
      this.finishRun();
      return;
    }

    this.closeSuccess();
    this.roundIndex = next;
    this.startRound(generateRound(next, this.round.cargo.key), true);
  }

  restartRun() {
    this.clearOverlays();
    this.scene.restart();
  }

  finishRun() {
    this.phase = 'complete';
    this.closeSuccess();
    this.roundText.setText(HUD.roundTemplate(TOTAL_ROUNDS, TOTAL_ROUNDS));

    // Emitted once, here: Game.jsx turns it into logPlaySession. `game` there
    // must equal the registry's progressKey ('game5').
    this.game.events.emit('making-splitting-groups-complete', {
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
  // SUCCESS CARD — per round.
  // ---------------------------------------------------------------------------
  showSuccess(left, right) {
    this.closeSuccess();
    this.checkButton.setVisible(false);

    const scrim = this.add
      .rectangle(
        this.scale.width / 2,
        this.scale.height / 2,
        this.scale.width,
        this.scale.height,
        SUCCESS.scrimColor,
        SUCCESS.scrimAlpha
      )
      .setDepth(SUCCESS.depth - 1);

    const panel = this.add.container(this.scale.width / 2, SUCCESS.panelY);

    const bg = this.add.graphics();
    bg.fillStyle(SUCCESS.panelFill, 1);
    bg.fillRoundedRect(
      -SUCCESS.panelW / 2,
      -SUCCESS.panelH / 2,
      SUCCESS.panelW,
      SUCCESS.panelH,
      SUCCESS.panelRadius
    );
    panel.add(bg);

    panel.add(
      this.add.text(0, SUCCESS.emojiY, successEmoji(this.streak), {
        fontSize: SUCCESS.emojiSize,
      }).setOrigin(0.5)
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
        .text(0, SUCCESS.bodyY, splitSummary(this.round, left, right), {
          fontSize: SUCCESS.bodySize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: SUCCESS.bodyColor,
          align: 'center',
          wordWrap: { width: SUCCESS.bodyWrap },
        })
        .setOrigin(0.5)
    );

    const isLast = this.roundIndex + 1 >= TOTAL_ROUNDS;
    panel.add(
      this.buildGradientButton(
        0,
        SUCCESS.buttonY,
        isLast ? SUCCESS.buttonLastLabel : SUCCESS.buttonLabel,
        SUCCESS.buttonTop,
        SUCCESS.buttonBottom,
        SUCCESS.buttonText,
        {
          fontSize: SUCCESS.buttonSize,
          paddingX: SUCCESS.buttonPadX,
          paddingY: SUCCESS.buttonPadY,
          shadowDrop: SUCCESS.buttonShadowDrop,
          shadowAlpha: SUCCESS.buttonShadowAlpha,
        },
        () => this.nextRound()
      )
    );

    this.popIn(panel, {
      popFromScale: SUCCESS.popFromScale,
      popMs: SUCCESS.popMs,
      popEase: SUCCESS.popEase,
    });

    this.successPanel = this.add.container(0, 0, [scrim, panel]).setDepth(SUCCESS.depth);
  }

  closeSuccess() {
    this.successPanel?.destroy(true);
    this.successPanel = null;
  }

  // ---------------------------------------------------------------------------
  // COMPLETE SCREEN
  // ---------------------------------------------------------------------------
  showCompleteScreen() {
    if (this.completePanel) return;

    // The play surfaces are HIDDEN rather than destroyed: `scene.restart()` is
    // what rebuilds them for Play again, so a hidden object costs nothing while
    // the card is up.
    [
      this.cardBg,
      this.cardContent,
      this.nova,
      // The badge AND its pill: two objects now, and either left visible would
      // float over the results card.
      this.streakBadge,
      this.streakBadgeBg,
      // The prompt glow and the tap target. The glow in particular must go: a
      // lit octopus behind an opaque results card reads as a stuck animation.
      this.novaGlowInner,
      this.novaGlowOuter,
      this.scaleBlock,
      this.bayCount,
      this.bayEmptyText,
      this.bayLabel?.container,
      this.helperBlock,
    ]
      .filter(Boolean)
      .forEach((obj) => obj.setVisible(false));

    Object.values(this.pieceViews).forEach((v) => v.container.setVisible(false));
    Object.values(this.rocketViews).forEach((v) => {
      v.container.setVisible(false);
      v.ring?.setVisible(false);
      v.goal.container.setVisible(false);
      // `label` is null now the chips are gone, so this has to be optional or the
      // results screen throws the moment it opens.
      v.label?.container.setVisible(false);
      v.hit.disableInteractive();

      // The fire is an ANIMATION: hiding it is not enough, because Phaser keeps
      // ticking its frames behind the results card. The fallback plume is a
      // Graphics with no play state, hence the optional calls.
      v.thruster?.stop?.();
      v.thruster?.setVisible(false);
    });
    this.checkButton.setVisible(false);
    // Disable the RECORD, not the object — see setBoardInteractive.
    if (this.novaHit?.input) this.novaHit.input.enabled = false;

    const panel = this.add.container(this.scale.width / 2, COMPLETE.panelY);

    const bg = this.add.graphics();
    bg.fillStyle(COMPLETE.panelFill, COMPLETE.panelFillAlpha);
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
        .text(0, COMPLETE.titleY, COMPLETE.titleTemplate(this.playerName), {
          fontSize: COMPLETE.titleSize,
          fontFamily: FONT,
          fontStyle: 'bold',
          color: COMPLETE.titleColor,
          align: 'center',
          wordWrap: { width: COMPLETE.titleWrap },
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

    // The star meter again, in the dark-on-white style.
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
        .text(
          COMPLETE.meterW / 2 + COMPLETE.meterTextGap,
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
      fontSize: COMPLETE.buttonSize,
      paddingX: COMPLETE.buttonPadX,
      paddingY: COMPLETE.buttonPadY,
      shadowDrop: COMPLETE.buttonShadowDrop,
      shadowAlpha: COMPLETE.buttonShadowAlpha,
    };

    panel.add(
      this.buildGradientButton(
        -COMPLETE.buttonOffsetX,
        COMPLETE.buttonY,
        COMPLETE.replayLabel,
        COMPLETE.replayTop,
        COMPLETE.replayBottom,
        COMPLETE.buttonText,
        buttonStyle,
        // Deferred one tick so the button's own pointerup finishes unwinding
        // before the restart destroys the object holding the handler.
        () => this.time.delayedCall(0, () => this.restartRun())
      )
    );

    panel.add(
      this.buildGradientButton(
        COMPLETE.buttonOffsetX,
        COMPLETE.buttonY,
        COMPLETE.homeLabel,
        COMPLETE.homeTop,
        COMPLETE.homeBottom,
        COMPLETE.buttonText,
        buttonStyle,
        () => this.requestHome()
      )
    );

    this.popIn(panel, {
      popFromScale: COMPLETE.popFromScale,
      popMs: COMPLETE.popMs,
      popEase: COMPLETE.popEase,
    });
    this.completePanel = this.add.container(0, 0, [panel]).setDepth(COMPLETE.depth);
  }

  clearOverlays() {
    // Immediate, not animated: this runs on the way into `scene.restart()`,
    // where a tween would be cancelled mid-flight by the rebuild anyway.
    this.cancelDrag();
    this.closeSuccess();
    this.completePanel?.destroy(true);
    this.completePanel = null;
    if (this.toastTimer) {
      this.toastTimer.remove(false);
      this.toastTimer = null;
    }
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
   * A two-stop gradient pill — the Check / Next / Play again family.
   *
   * createPillButton paints a single flat colour by design, so a gradient pill is
   * built here. The CLICK TARGET IS A DEDICATED RECT the pill's exact footprint
   * plus its shadow step: a bare Container has no bounds for Phaser to derive a
   * hit area from, so the target is declared rather than guessed.
   */
  buildGradientButton(x, y, label, topColor, bottomColor, textColor, style, onTap) {
    const { fontSize, paddingX, paddingY, shadowDrop, shadowAlpha } = style;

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

    const hit = this.add
      .rectangle(0, shadowDrop / 2, w, h + shadowDrop, 0x000000, 0)
      .setInteractive({ useHandCursor: true });

    hit.on('pointerup', () => {
      container.setScale(1);
      onTap();
    });
    hit.on('pointerdown', () => container.setScale(0.96));
    hit.on('pointerout', () => container.setScale(1));

    container.add([g, text, hit]);

    // The hit rect is exposed on the container so input can be toggled on the
    // thing that actually owns the hit area — see setBoardInteractive.
    container.hitRect = hit;

    return container;
  }

  // ---------------------------------------------------------------------------
  // SOUND — the shared cross-game SFX. The round already gets confetti and a
  // card, so there is no bespoke victory clip to download on school Wi-Fi.
  // ---------------------------------------------------------------------------
  playPop() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.pop1Key)) return;
    this.sound.play(SFX.pop1Key, { volume: SFX.pop1Volume });
  }

  playWrongSound() {
    if (this.sound.mute || !this.cache.audio.exists(SFX.wrongKey)) return;
    this.sound.play(SFX.wrongKey, { volume: SFX.wrongVolume });
  }

  // ---------------------------------------------------------------------------
  // CONFETTI — a short burst from the shared baked piece textures.
  // ---------------------------------------------------------------------------
  burstConfetti(count) {
    const dotKey = makeConfettiTexture(this);
    const squareKey = makeConfettiSquareTexture(this);
    const { width: W, height: H } = this.scale;

    // Every piece is released ABOVE the canvas, so the burst falls IN rather than
    // materialising part-way down the screen.
    const spawnY = H * CONFETTI.spawnYAboveMul;

    for (let i = 0; i < count; i += 1) {
      const fromX = Phaser.Math.Between(W * CONFETTI.spawnXMinFrac, W * CONFETTI.spawnXMaxFrac);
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
