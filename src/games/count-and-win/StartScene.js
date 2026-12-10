// StartScene.js
// Count & Win! — the instruction screen shown once before the game begins.
//
// A full-screen illustrated guide, the Play button parked near the bottom, and the
// intro narration playing underneath. Tapping Play STOPS the narration and hands
// over to GameScene.
//
// WHY THE NARRATION IS HANDLED HERE AND NOT VIA ensureBgMusic
// ----------------------------------------------------------
// The intro is a one-shot VOICE track, not the music bed. ensureBgMusic() is for a
// looping bed and deliberately survives scene changes (the SoundManager is
// per-Game, not per-Scene) — using it here would leave the narration playing over
// round 1. This scene owns its own Sound handle and destroys it on the way out, so
// the intro can only ever be heard on this screen.
//
// AUTOPLAY: browsers block audio until the page has had a user gesture. The child
// reached this screen by tapping a game card, so playback usually succeeds; when it
// does not, the first pointerdown retries instead of showing an error a
// four-year-old cannot act on.
import BaseScene from '@/phaser/BaseScene';
import { ensureBgMusic } from '@/phaser/common/audioState';
import { SFX, START } from '@/games/count-and-win/tuning';

export default class StartScene extends BaseScene {
  constructor() {
    super('StartScene');
    this.intro = null;
    this.started = false;
  }

  create() {
    // A restart re-runs create() on the SAME instance, so the per-run state is
    // reset here rather than in the constructor — otherwise a second visit would
    // arrive with `started` already true and Play would do nothing.
    this.started = false;
    this.intro = null;

    this.buildGuide();
    this.buildPlayButton();

    // THE MUSIC BED STARTS HERE, not on the Play tap.
    //
    // It used to begin in GameScene.create(), which meant the instruction screen
    // the child is looking at was silent — the music only arrived once they had
    // already committed. ensureBgMusic() is deliberately safe to call from every
    // scene: it REUSES the existing `bgMusic` Sound instead of restarting it, so
    // the bed runs continuously across the StartScene -> GameScene handover with
    // no audible seam or restart.
    ensureBgMusic(this, SFX.bgMusicVolume);

    this.startIntro();

    // Any tap that is not on the button still counts as the gesture the browser
    // wants, so it is the natural moment to retry audio the browser blocked.
    // Both drives are retried: the music (its own `unlocked` listener also covers
    // this) and the narration (which has no such listener).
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
  // COVER fit: scale = max(W/artW, H/artH). At the art's native 1024x1536 that is
  // exactly the canvas aspect, so it fills with no crop at all; for any other
  // aspect it crops rather than letterboxing, which is what keeps it reading as a
  // full screen instead of a picture on a background.
  // ---------------------------------------------------------------------------
  buildGuide() {
    const { width: W, height: H } = this.scale;

    if (this.textures.exists(START.guideImageKey)) {
      const guide = this.add
        .image(W / 2, H / 2, START.guideImageKey)
        .setDepth(0);

      const cover = Math.max(W / guide.width, H / guide.height);
      guide.setScale(cover);

      // Fade in from the loader, so the handover is not a hard cut.
      guide.setAlpha(0);
      this.tweens.add({
        targets: guide,
        alpha: 1,
        duration: START.fadeInMs,
        ease: 'Sine.easeOut',
      });
    } else {
      // The guide failed to load. The screen still has to WORK, so it falls back to
      // a flat backdrop rather than leaving a blank canvas with a button on it.
      this.add
        .rectangle(W / 2, H / 2, W, H, START.fadeColor, 1)
        .setDepth(0);
    }
  }

  // ---------------------------------------------------------------------------
  // THE PLAY BUTTON — the art, near the bottom, with a slow "come play" bob.
  // ---------------------------------------------------------------------------
  buildPlayButton() {
    const { width: W, height: H } = this.scale;
    const cy = H - START.playBottomInset - START.playHeight / 2;

    // A soft dark shadow beneath the pill, so it sits ON the artwork instead of
    // floating over it. Drawn first, so it is behind the button.
    const shadow = this.add.graphics().setDepth(START.depth - 1);
    const shadowW = START.playHeight * (550 / 200) * 0.94;
    shadow.fillStyle(0x0b1e33, 0.18);
    shadow.fillRoundedRect(
      W / 2 - shadowW / 2,
      cy - START.playHeight / 2 + 8,
      shadowW,
      START.playHeight,
      START.playHeight / 2
    );

    let button;
    if (this.textures.exists(START.playImageKey)) {
      button = this.add.image(W / 2, cy, START.playImageKey).setDepth(START.depth);

      // The HEIGHT is tuned and the width follows the art's aspect, so the button
      // is never squashed — the same rule the farmer and the basket use.
      const source = this.textures.get(START.playImageKey).source[0];
      this.playBaseScale = START.playHeight / source.height;
      button.setScale(this.playBaseScale);
    } else {
      // The button art failed to load. A child who cannot see a Play button cannot
      // start the game, so this falls back to the shared pill rather than nothing.
      const pill = this.createPillButton(W / 2, cy, '\u25B6  Play', {
        fontSize: '32px',
        bgColor: 0x22c55e,
        textColor: '#ffffff',
        paddingX: 44,
        paddingY: 16,
        depth: START.depth,
      });
      button = pill.container;
      this.playBaseScale = 1;
    }

    this.tweens.add({
      targets: button,
      y: cy - START.bobPx,
      duration: START.bobMs,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // THE TAP TARGET IS ITS OWN RECTANGLE, sized to the drawn button. Phaser cannot
    // derive a reliable hit shape for a Container, and an Image's hit box would
    // follow the bob but not the shadow — a plain rect at the button's centred
    // position is both larger and more predictable.
    const hitW = START.playHeight * (550 / 200);
    const hit = this.add
      .rectangle(W / 2, cy, hitW, START.playHeight, 0x000000, 0)
      .setDepth(START.depth + 1)
      .setInteractive({ useHandCursor: true });

    this.playButton = button;
    this.playHit = hit;

    hit.on('pointerdown', () => {
      if (this.started) return;
      this.tweens.add({
        targets: [button, hit],
        scaleX: this.playBaseScale * START.pressScale,
        scaleY: this.playBaseScale * START.pressScale,
        duration: START.pressMs,
      });
      button.setAlpha(0.92);
    });

    hit.on('pointerup', () => this.releaseIntro());
  }

  // ---------------------------------------------------------------------------
  // THE INTRO NARRATION
  // ---------------------------------------------------------------------------
  startIntro() {
    // Already playing, or already handed over: nothing to do.
    if (this.intro || this.started) return;

    // Respect the shared mute preference — a child who muted the last game should
    // not be greeted by a voice on this one.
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
   */
  releaseIntro() {
    if (this.started) return;
    this.started = true;

    this.stopIntro();
    this.input.enabled = false;

    this.time.delayedCall(START.handoverMs, () => this.scene.start('GameScene'));
  }
}
