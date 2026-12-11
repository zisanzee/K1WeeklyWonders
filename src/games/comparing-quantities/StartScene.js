// StartScene.js
// Comparing Quantities — the "how to play" screen shown once before round 1.
//
// A full-screen illustrated guide, an animated Play button near the bottom, and
// the intro narration playing underneath. Tapping Play STOPS the narration and
// hands over to GameScene.
//
// THE MUSIC BED STARTS ON ARRIVAL, not on the Play tap. A silent instruction
// screen made the game feel unresponsive before the child had even committed.
// ensureBgMusic() is safe to call from every scene: it REUSES the existing
// `bgMusic` Sound rather than restarting it, so the bed runs continuously across
// StartScene -> GameScene with no seam and no restart.
//
// THE NARRATION IS A SEPARATE HANDLE, deliberately NOT routed through
// ensureBgMusic(). That helper is for the looping bed and intentionally survives
// scene changes, so an intro played through it would keep talking over round 1.
// This scene owns its own Sound and destroys it on the way out, which is the only
// way the intro can be guaranteed to be heard on this screen alone.
//
// AUTOPLAY: browsers block audio until the page has had a user gesture. The child
// reached this screen by tapping a game card, so playback usually succeeds; when
// it does not, the first pointerdown retries rather than showing an error a
// four-year-old cannot act on.
import BaseScene from '@/phaser/BaseScene';
import { ensureBgMusic } from '@/phaser/common/audioState';
import { SFX, START } from '@/games/comparing-quantities/tuning';

export default class StartScene extends BaseScene {
  constructor() {
    super('StartScene');
    this.intro = null;
    this.started = false;
  }

  create() {
    // scene.restart() re-runs create() on the SAME instance, so per-visit state is
    // reset here rather than in the constructor — otherwise a second visit would
    // arrive with `started` already true and Play would do nothing.
    this.started = false;
    this.intro = null;

    this.buildGuide();
    this.buildPlayButton();

    // THE BED STARTS HERE. GameScene calls ensureBgMusic() again on entry, which
    // simply re-asserts the volume on the Sound that is already playing.
    ensureBgMusic(this, SFX.bgMusicVolume);

    this.startIntro();

    // Any tap that is not on the button is still the gesture the browser wants, so
    // it is the natural moment to retry audio that autoplay blocked. Both drives
    // are retried: the bed (its own `unlocked` listener also covers this) and the
    // narration, which has no such listener.
    if (START.retryIntroOnTouch) {
      this.input.once('pointerdown', () => {
        ensureBgMusic(this, SFX.bgMusicVolume);
        if (!this.started) this.startIntro();
      });
    }

    // Tear the narration down with the scene. Without this a child who tapped Play
    // mid-sentence would hear the rest of the intro over round 1.
    this.events.once('shutdown', () => this.stopIntro());
    this.events.once('destroy', () => this.stopIntro());
  }

  // ---------------------------------------------------------------------------
  // THE GUIDE — full-bleed.
  //
  // COVER fit: scale = max(W/artW, H/artH). The current art is 720x1080, exactly
  // the canvas, so the scale is 1.0 and it is pixel-perfect with no crop; a
  // replacement of any other shape crops rather than letterboxing, which is what
  // keeps it reading as a full screen instead of a picture on a background.
  // ---------------------------------------------------------------------------
  buildGuide() {
    const { width: W, height: H } = this.scale;

    if (this.textures.exists(START.guideImageKey)) {
      const guide = this.add.image(W / 2, H / 2, START.guideImageKey).setDepth(0);
      const frame = this.textures.getFrame(START.guideImageKey);
      guide.setScale(Math.max(W / frame.width, H / frame.height));

      // Fade in from the loader, so the handover is not a hard cut.
      guide.setAlpha(0);
      this.tweens.add({
        targets: guide,
        alpha: 1,
        duration: START.fadeInMs,
        ease: 'Sine.easeOut',
      });
      return;
    }

    // The guide failed to load. The screen still has to WORK, so it falls back to
    // a flat backdrop rather than leaving a blank canvas with a button on it.
    this.add.rectangle(W / 2, H / 2, W, H, START.fadeColor, 1).setDepth(0);
  }

  // ---------------------------------------------------------------------------
  // THE PLAY BUTTON — the art, near the bottom, animated.
  //
  // THREE independent layers, on three different periods, so the button reads as
  // inviting rather than as one obvious loop:
  //
  //   1. a glow behind it, breathing on its slowest period;
  //   2. the image, breathing in scale on a medium period;
  //   3. the whole thing bobbing in POSITION on the fastest period.
  //
  // The scale tween targets `baseScale` multiplied by the breathe factor, never
  // an absolute 1 — the image's scale is derived from its aspect, and animating to
  // 1 would squash a 2.75:1 button into its texture's native size.
  // ---------------------------------------------------------------------------
  buildPlayButton() {
    const { width: W, height: H } = this.scale;
    const cy = H - START.playBottomInset - START.playHeight / 2;

    // The button art's own aspect, so a replacement of another shape still draws
    // at the tuned HEIGHT without being squashed.
    let baseScale = 1;
    let artW = START.playHeight * 2.75;
    if (this.textures.exists(START.playImageKey)) {
      const frame = this.textures.getFrame(START.playImageKey);
      baseScale = START.playHeight / frame.height;
      artW = frame.width * baseScale;
    }
    this.playBaseScale = baseScale;

    // THE BOBBER is the thing that moves. Everything inside it is drawn at the
    // CONTAINER'S ORIGIN (0,0) — never at scene coordinates — because a child
    // positioned at (W/2, cy) inside a container at (W/2, cy) would be drawn at
    // (W, 2*cy). Keeping the whole button local is what lets the bob be a single
    // `y` tween on ONE object while the scale and glow animate independently.
    const bobber = this.add.container(W / 2, cy).setDepth(START.depth);

    // THE GLOW, behind the button. A rounded rect rather than a blurred halo,
    // because Phaser's Graphics cannot blur; a wide band at low alpha reads as a
    // glow once it is pulsing.
    const glow = this.add.graphics();
    const drawGlow = (alpha) => {
      glow.clear();
      glow.fillStyle(START.glowColor, alpha);
      const pad = START.glowPadPx;
      glow.fillRoundedRect(
        -artW / 2 - pad,
        -START.playHeight / 2 - pad,
        artW + pad * 2,
        START.playHeight + pad * 2,
        (START.playHeight + pad * 2) / 2
      );
    };
    drawGlow(START.glowAlphaMin);
    bobber.add(glow);
    this.tweens.addCounter({
      from: START.glowAlphaMin,
      to: START.glowAlphaMax,
      duration: START.glowMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      onUpdate: (tween) => drawGlow(tween.getValue()),
    });

    let button;
    if (this.textures.exists(START.playImageKey)) {
      button = this.add.image(0, 0, START.playImageKey).setScale(baseScale);
    } else {
      // The art failed to load. A child who cannot see a Play button cannot start
      // the game, so this falls back to the shared pill rather than nothing.
      const pill = this.createPillButton(0, 0, '\u25B6  Play', {
        fontSize: '32px',
        bgColor: 0x22c55e,
        textColor: '#ffffff',
        paddingX: 44,
        paddingY: 16,
      });
      button = pill.container;
    }
    bobber.add(button);

    // The bob: ONE tween on the container's y.
    this.tweens.add({
      targets: bobber,
      y: cy - START.bobPx,
      duration: START.bobMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // The breathe: a separate tween on the IMAGE, so position and scale never
    // compete for the same property. It targets baseScale * factor, never 1.
    if (this.textures.exists(START.playImageKey)) {
      this.tweens.add({
        targets: button,
        scaleX: baseScale * START.breatheScale,
        scaleY: baseScale * START.breatheScale,
        duration: START.breatheMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    // THE TAP TARGET IS ITS OWN RECTANGLE, sized to the WIDEST the button ever
    // gets and placed on the bob's MIDPOINT.
    //
    // Phaser cannot derive a reliable hit shape for a Container, and this button
    // MOVES (bob) and GROWS (breathe), so the rect has to cover the union of those
    // extremes rather than the resting size — otherwise the bottom edge of a
    // breathing button falls outside its own hit area and a tap there does
    // nothing. That is why the height is derived from breatheScale AND bobPx
    // instead of being the resting height.
    const hitH = START.playHeight * START.breatheScale + START.bobPx;
    const hit = this.add
      .rectangle(W / 2, cy - START.bobPx / 2, artW, hitH, 0x000000, 0)
      .setDepth(START.depth + 1)
      .setInteractive({ useHandCursor: true });

    this.playButton = button;
    this.playBobber = bobber;
    this.playHit = hit;

    hit.on('pointerdown', () => {
      if (this.started) return;
      this.tweens.add({
        targets: bobber,
        scaleX: START.pressScale,
        scaleY: START.pressScale,
        duration: START.pressMs,
        ease: 'Quad.easeOut',
      });
      button.setAlpha(0.94);
    });

    hit.on('pointerup', () => this.releaseIntro());
  }

  // ---------------------------------------------------------------------------
  // THE INTRO NARRATION
  // ---------------------------------------------------------------------------
  startIntro() {
    // Already playing, or already handed over: nothing to do.
    if (this.intro || this.started) return;

    // Respect the shared mute preference — a child who muted the previous game
    // should not be greeted by a voice on this one.
    if (this.sound.mute) return;
    if (!this.cache.audio.exists('intro')) return;

    const sound = this.sound.add('intro', { volume: START.introVolume });
    this.intro = sound;

    // A clip that finishes on its own must clear the handle, or a later tap would
    // try to stop an already-destroyed Sound.
    sound.once('complete', () => {
      sound.destroy();
      if (this.intro === sound) this.intro = null;
    });

    // `play()` can resolve to false when autoplay is blocked; dropping the handle
    // then lets the pointerdown retry start it properly.
    const played = sound.play();
    if (played === false) {
      sound.destroy();
      this.intro = null;
    }
  }

  stopIntro() {
    if (!this.intro) return;
    this.intro.stop();
    this.intro.destroy();
    this.intro = null;
  }

  /**
   * Play was pressed: silence the narration, then hand over.
   *
   * The narration is stopped BEFORE the delay and before the scene change, so it
   * cannot bleed into the first round. `started` guards against a second tap
   * starting the game twice.
   *
   * The MUSIC BED is deliberately NOT stopped — it is the game's own bed and the
   * next scene expects to inherit it already playing.
   */
  releaseIntro() {
    if (this.started) return;
    this.started = true;

    this.stopIntro();
    this.input.enabled = false;

    this.time.delayedCall(START.handoverMs, () => this.scene.start('GameScene'));
  }
}
