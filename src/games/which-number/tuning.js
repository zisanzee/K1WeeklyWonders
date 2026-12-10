// tuning.js
// Which Number? (Ollie's Number Reef) — THE TUNING FILE.
//
// Every adjustable number the scene reads lives here, so the whole game can be
// moved, resized and re-timed by eye without touching GameScene.js. Nothing in
// this file is stateful and it imports nothing, so saving it is always safe.
//
// Coordinates are INTERNAL pixels on the shared 720x1080 portrait canvas (see
// DEFAULT_BASE_RESOLUTION in @/phaser/config — the same canvas every other
// Phaser game in the project uses). x = 0 is the left edge, y = 0 the top,
// (360, 540) is the centre.
//
// THE LAYOUT, top to bottom (no title, no star bar — deliberately removed so
// the play area gets the whole screen):
//
//   HUD       Home (left) · round · level pill · mute (right)   y ≈ 46
//   Ollie     LARGE octopus on a spotlight                     y ≈ 110..330
//   bubble    the question                                     y ≈ 400
//   slider    1..10 tap grid, tap LEFT / RIGHT to step         y ≈ 560..730
//   answers   three spelled pills                              y ≈ 830
//
// Nothing here is a drag target: every control is a straightforward tap, sized
// generously, because these are four-to-six year olds on a shared tablet.

// ---------------------------------------------------------------------------
// BACKDROP — the sea. The React version's vertical gradient, painted as two
// stacked gradient rects (Phaser's fillGradientStyle only takes a pair of
// colours, so a real 3-stop blend is two of them back to back).
// ---------------------------------------------------------------------------
export const BACKGROUND_COLOR = '#123A6B';

export const SKY = {
  top: 0x8fe9e4,
  mid: 0x2fa8c9,
  bottom: 0x123a6b,
  // Where the top→mid blend hands over to mid→bottom, as a fraction of height.
  midStop: 0.55,
};

// Rising bubbles: decorative only, behind everything.
export const BUBBLES = {
  count: 10,
  depth: -9,
  sizeMin: 10,
  sizeMax: 34,
  riseMinMs: 7000,
  riseMaxMs: 14000,
  // Horizontal spread as a fraction of the canvas width.
  xMinFrac: 0.04,
  xMaxFrac: 0.96,
  fillColor: 0xffffff,
  fillAlpha: 0.16,
  lineColor: 0xffffff,
  lineAlpha: 0.4,
  // Re-spawned this far below the bottom edge so a bubble enters from beneath
  // rather than popping into existence on the floor line.
  spawnBelowPx: 40,
};

// Swimming fish, also decorative. Kept to the OUTER bands of the screen so they
// never swim behind the question bubble or the answer pills.
export const FISH = {
  depth: -8,
  fontSize: '42px',
  alpha: 0.85,
  // Every crossing starts this far off the right edge and ends this far off the
  // left edge, as a fraction of canvas width (1.1 = fully clear plus a margin).
  fromFrac: 1.1,
  toFrac: -0.1,
  list: [
    { emoji: '\uD83D\uDC20', yFrac: 0.055, durationMs: 19000, delayMs: 0 },
    { emoji: '\uD83D\uDC1F', yFrac: 0.35, durationMs: 24000, delayMs: 3000 },
    { emoji: '\uD83D\uDC21', yFrac: 0.055, durationMs: 28000, delayMs: 7000 },
  ],
  // Vertical flutter range for a fish as it laps, as a fraction of height.
  flutterFromFrac: 0.04,
  flutterToFrac: 0.4,
};

// The dark sea-floor silhouette across the bottom, with slow swaying plants.
export const SEA_FLOOR = {
  depth: -7,
  heightFrac: 0.11,
  backColor: 0x0b2c52,
  backAlpha: 0.85,
  frontColor: 0x082243,
  backAmpPx: 26,
  frontAmpPx: 14,
  plants: [
    { emoji: '\uD83C\uDF3F', xr: 0.13, size: '40px', swayMs: 3400, delayMs: 0, liftPx: 8 },
    { emoji: '\uD83E\uDEB8', xr: 0.42, size: '34px', swayMs: 3400, delayMs: 600, liftPx: 12 },
    { emoji: '\uD83C\uDF3F', xr: 0.76, size: '40px', swayMs: 3400, delayMs: 1100, liftPx: 8 },
    { emoji: '\uD83D\uDC1A', xr: 0.93, size: '34px', swayMs: 0, delayMs: 0, liftPx: 14 },
  ],
  swayDeg: 5,
};

// ---------------------------------------------------------------------------
// HUD — Home on the left, then the round/level readout, then mute on the right.
//
// THE STAR METER IS GONE (and the title with it): the bar was decoration that
// ate a whole row, and the round counter + level pill already say everything a
// child needs. Stars are still tallied for the end screen and logPlaySession.
// ---------------------------------------------------------------------------
export const HUD = {
  depth: 40,
  y: 48,
  // NO HOME BUTTON: it lives outside the canvas in GamePage.jsx, so drawing one
  // in here was a duplicate. That is why there are no `home*` values — the row
  // is just the centred readout and mute.
  muteX: 664,
  // The readout: "Round 3 of 15" over the level pill. With the in-canvas Home
  // button gone this is simply centred on the canvas — the only thing it has to
  // clear is mute on the right.
  readoutX: 360,
  roundYOffset: 0,
  roundSize: '30px',
  roundColor: '#ffffff',
  roundTemplate: (current, total) => `Round ${current} of ${total}`,
  pillYOffset: 40,
  pillSize: '22px',
  pillPaddingX: 18,
  pillPaddingY: 7,
  pillBorderWidth: 2,
  // The three level themes. `pillBg`/`pillText` dress the level pill;
  // `accentTop`/`accentBottom` are the gradient used on that level's primary
  // buttons; `emoji` decorates the answer pills. These ARE the React original's
  // three levels (Shallow Waters / Coral Garden / Deep Trench).
  levelThemes: [
    {
      label: 'Shallow Waters',
      emoji: '\uD83D\uDC1A',
      pillBg: 0xbae6fd,
      pillText: '#0f766e',
      accentTop: 0x2dd4bf,
      accentBottom: 0x14b8a6,
    },
    {
      label: 'Coral Garden',
      emoji: '\uD83E\uDEB8',
      pillBg: 0xbbf7d0,
      pillText: '#0369a1',
      accentTop: 0x38bdf8,
      accentBottom: 0x0ea5e9,
    },
    {
      label: 'Deep Trench',
      emoji: '\uD83E\uDDB1',
      pillBg: 0xfecaca,
      pillText: '#4338ca',
      accentTop: 0x818cf8,
      accentBottom: 0x6366f1,
    },
  ],
  // The 15-round progress dots, directly under the readout. Pushed down so the
  // taller round text and pill do not crowd them.
  dotsYOffset: 72,
  dotRadius: 4,
  dotGapPx: 17,
  dotDoneColor: 0xffffff,
  dotUpcomingColor: 0xffffff,
  dotUpcomingAlpha: 0.3,
  dotCurrentColor: 0xfde047,
  dotGroupEvery: 5,
  dotDividerW: 2,
  dotDividerH: 13,
  dotDividerColor: 0xffffff,
  dotDividerAlpha: 0.4,
  dotPulseScale: 1.5,
  dotPulseMs: 900,
};

// ---------------------------------------------------------------------------
// OLLIE — the octopus and its speech bubble.
//
// MUCH BIGGER than before: Ollie is the character the child is being asked by,
// and at the old 86px it read as an icon next to the text rather than as the
// one talking. There is room now that the title row is gone.
// ---------------------------------------------------------------------------
export const OLLIE = {
  depth: 12,
  // The octopus art, loaded from assets.js (IMAGES.octopus).
  imageKey: 'octopus',
  // The vertical band available to the character: the dots end at y≈130 and the
  // bubble's tail starts at y≈368, so there is 238px to work in. The sprite is
  // centred in it rather than sitting on the dots.
  y: 228,
  // Display height in internal px. The width follows the art's own aspect, so
  // the sprite is never squashed however the source is sized. Nudged back UP from
  // 124: the character sits in a generous band (dots end at y≈130, the bubble
  // tail starts at y≈368) and was reading smaller than the space allowed.
  imageHeight: 200,
  // The spotlight behind him, kept just inside the sprite so it reads as a
  // glow around the character rather than a second graphic.
  haloRadius: 88,
  haloColor: 0xffffff,
  haloAlpha: 0.16,
  // A second, wider and fainter ring, so the spotlight has a soft edge rather
  // than a hard disc.
  haloOuterScale: 1.35,
  haloOuterAlpha: 0.07,

  // SPEAKING HIGHLIGHT — while a voice line is playing, the halo brightens and
  // warms so it is visually obvious that Ollie is the one talking. These are the
  // values the halo animates TO and back from; the resting values are the two
  // above. Fading rather than cutting, because a snap would read as a glitch on
  // a slow tablet.
  speakHaloColor: 0xfff2b0,
  speakHaloAlpha: 0.38,
  speakHaloOuterAlpha: 0.16,
  speakHaloFadeMs: 200,
  // THE HIGHLIGHT PULSES while a line plays, rather than sitting at one level.
  // A static brighter disc is easy to miss next to Ollie's own idle motion; a
  // breathing glow tracks the voice the way a speaking indicator should.
  //
  // These are the FLOOR values of the pulse — the tween runs from here up to the
  // `speakHalo*` values above and back, so the glow never drops below the
  // resting halo and never fully dims mid-sentence.
  speakPulseAlpha: 0.26,
  speakPulseOuterAlpha: 0.11,
  speakPulseMs: 620,

  // TAPPING OLLIE REPLAYS THE QUESTION. The art is the cue, this pad is the
  // target — bigger than the sprite so a child does not have to hit it exactly.
  tapPadScale: 1.5,
  // IDLE ANIMATION — ONE sprite, DISTORTED, never separated.
  //
  // An earlier attempt cut the art into a head frame and an arms frame and
  // animated them separately. That is wrong for a single flat PNG: any rotation
  // or scale difference between the halves opens a visible SEAM and the octopus
  // appears to come apart.
  //
  // Instead the whole sprite is transformed about a pivot set ABOVE its centre
  // (`pivotFrac`). Rotation about that point barely moves the head — which sits
  // near the pivot — while the tentacles, being twice as far from it, travel
  // roughly twice as far. The lower half therefore reads as swinging and
  // drifting on its own, with nothing to detach.
  //
  // pivotFrac is a fraction of the ART's height from its TOP: 0 = very top,
  // 0.5 = centre. 0.30 sits between the eyes and the head's base.
  pivotFrac: 0.3,
  bobDeg: 5,
  bobPx: 6,
  bobMs: 3000,
  // The squash/stretch. Out of phase with the bob, so the body settles and
  // widens as it sinks and stretches as it rises — the classic breathing read.
  breatheScaleX: 1.045,
  breatheScaleY: 0.965,
  breatheMs: 2400,
  // A slow sideways drift, on its own period again, so the character never
  // repeats exactly and looks like it is holding station in water.
  swayPx: 3,
  swayMs: 4200,
  shakeDeg: 7,
  shakeMs: 340,

  bubbleY: 404,
  // The bubble grows to fit its sentence, up to these rails.
  bubbleMaxW: 576,
  bubbleMinW: 210,
  bubblePaddingX: 30,
  bubblePaddingY: 20,
  bubbleRadius: 32,
  bubbleColor: 0xffffff,
  // The little tail triangle on top, pointing at the octopus.
  tailW: 32,
  tailH: 24,

  textSize: '30px',
  textColor: '#334155',
  keywordColor: '#0d9488',
  wrongText: 'Not quite! Try again \uD83D\uDCAA',
  wrongTextColor: '#ea580c',
  // Gap between the three prompt words, so the coloured keyword never collides.
  partGapPx: 11,
  // Wrapped width for the prompt, inside the bubble padding.
  textWrapInset: 52,
};

// ---------------------------------------------------------------------------
// SLIDER — the 1..10 row.
//
// NO DRAGGING. Five numbers are on screen in a fixed window; tapping the LEFT
// third of the row steps one lower, the RIGHT third one higher, and the middle
// third (or the number itself) selects that number. The tap zones are the full
// height of the row and a third of its width each, so a child cannot miss — the
// arrows are a visual cue, not a precise target.
//
// The strip never scrolls freely, so there is no inertia, no snapping, no
// gesture state and nothing to stutter: a step is one tween of one number.
// ---------------------------------------------------------------------------
export const SLIDER = {
  depth: 14,
  centerX: 360,
  bandCenterY: 604,
  // One number's slot. Five slots are visible, so the band is exactly 5 x this
  // wide: 480px → 120..600, leaving a 120px margin each side for the arrow and
  // the edge rail. Slightly smaller than the old 112 (the whole slider shrank).
  tileWidth: 96,
  // Tall enough for the spelled word ABOVE the number disc and the 📍 marker
  // BELOW it.
  tileHeight: 168,
  bandRadius: 38,
  bandColor: 0x0b2c52,
  // A dark translucent pane, so white numbers stay legible at every sky
  // brightness and the band reads as a window rather than a white wash.
  bandAlpha: 0.3,
  bandBorderW: 4,
  bandBorderColor: 0xffffff,
  bandBorderAlpha: 0.6,
  // Soft outer glow so the band sits on the sea instead of floating in it.
  bandGlowColor: 0x9ff5ff,
  bandGlowAlpha: 0.10,
  bandGlowSpreadPx: 20,
  bandGlowSteps: 3,

  // Non-selected numbers are drawn back a little. The number row is now baked
  // into a RenderTexture (see GameScene.buildStripTexture) which clips to its
  // own bounds, so there is no per-tile edge fade to tune any more — this alpha
  // is baked into the texture once.
  dimAlpha: 0.55,

  // Number disc, resting and selected.
  numSize: 72,
  numHighlightSize: 92,
  numFontSize: '36px',
  numHighlightFontSize: '44px',
  numColor: '#f0fdff',
  numHighlightColor: '#3b2a06',
  numBg: 0xffffff,
  numBgAlpha: 0.16,
  numHighlightTop: 0xfde047,
  numHighlightBottom: 0xfb923c,
  numHighlightShadow: 0x0b2c52,
  numHighlightShadowAlpha: 0.45,
  numHighlightShadowDrop: 8,
  // The selected number pulses gently, so the eye is drawn to it.
  highlightPulseScale: 1.06,
  highlightPulseMs: 1400,

  // The spelled word above the selected number. ONLY the selected number is ever
  // spelled — a row of five spelled numbers competes with the answer pills.
  wordFontSize: '18px',
  wordHighlightColor: '#3b2a06',
  wordHighlightBg: 0xfde047,
  wordPaddingX: 9,
  wordPaddingY: 4,
  wordRadius: 11,
  wordYOffset: -64,

  // THE REFERENCE NUMBER'S CUE. Replaces the old 📍 pin, which was a LIVE object
  // drawn on top of the row and therefore could NOT be clipped by the window —
  // it hung outside the band whenever the reference number was off screen.
  //
  // The cue is baked INTO the row texture, so it clips with everything else: a
  // slightly brighter disc behind the number, deliberately far quieter than the
  // solid yellow highlight on the selected number.
  refDiscInflatePx: 5,
  refDiscColor: 0xffffff,
  refDiscAlpha: 0.20,
  refRingColor: 0xffffff,
  refRingAlpha: 0.45,
  refRingWidth: 2,

  // Step arrows, one at each end of the band. BIGGER than before: with the band
  // narrowed to 480px the margins are 120px each, so a 40px disc still clears
  // the canvas (left centre at x=74, spanning 34..114) while reading as a real
  // button rather than a tick mark.
  arrowRadius: 40,
  arrowGapPx: 6,
  arrowBg: 0xffffff,
  arrowBgAlpha: 0.94,
  arrowText: '#0f766e',
  arrowDisabledAlpha: 0.25,
  arrowFadeMs: 150,
  chevronW: 22,
  chevronH: 26,

  // THE STEP TRIGGERS are two edge rails, NOT parts of the band. Each is the
  // full margin between the screen edge and the band (120px on a 720 canvas,
  // now that the band is 480px wide), and runs the band height plus generous
  // vertical padding, so a child taps the far left/right of the screen rather
  // than having to reach into the numbers. The band itself is completely inert
  // — the strip is a readout, not a control.
  railPadY: 44,

  // Motion. A step is a short slide of the row plus a pop on the new selection.
  stepMs: 280,
  stepEase: 'Cubic.easeOut',
};

// ---------------------------------------------------------------------------
// ANSWERS — the three spelled answer pills.
// ---------------------------------------------------------------------------
export const ANSWERS = {
  depth: 16,
  // Pushed down from the old 806 as asked. The row's shadow ends ≈912 and the
  // sea floor starts at ≈961, so this is as low as it can sit cleanly.
  y: 860,
  gapPx: 14,
  // Three pills at 34px plus two gaps: ~600px. Allowed up to 664 (the canvas
  // minus a ~28px margin either side).
  maxRowW: 664,
  fontSize: '34px',
  paddingX: 24,
  paddingY: 24,
  // The actual radius is min(height / 2, this), so a short pill is a true
  // capsule and an unusually tall one never becomes a blob.
  radiusMax: 46,
  borderWidth: 4,
  borderColor: 0xffffff,
  textColor: '#0f766e',
  // A soft glow under the row, so the three answers read as a group of tappable
  // things rather than as floating text.
  glowColor: 0x9ff5ff,
  glowAlpha: 0.12,
  glowSpreadPx: 14,
  glowSteps: 3,
  shadowDrop: 8,
  shadowAlpha: 0.15,
  // States.
  wrongBg: 0xfee2e2,
  wrongTextColor: '#ef4444',
  wrongBorderColor: 0xfca5a5,
  correctBg: 0xdcfce7,
  correctTextColor: '#16a34a',
  correctBorderColor: 0x86efac,
  dimAlpha: 0.4,
  shakePx: 8,
  shakeMs: 320,
};

// ---------------------------------------------------------------------------
// FEEDBACK — the wrong-answer signal.
// ---------------------------------------------------------------------------
export const FEEDBACK = {
  // How long the "Not quite!" bubble stays up before the question returns.
  wrongHoldMs: 700,
  // A soft red wash over the whole canvas, cheaper and less alarming than a
  // camera flash over the sea.
  vignetteColor: 0xff6b6b,
  vignetteAlpha: 0.16,
  vignetteMs: 260,
  vignetteDepth: 30,
};

// ---------------------------------------------------------------------------
// CORRECT FEEDBACK — what happens on a right answer.
//
// THERE IS NO "NEXT ROUND" PANEL ANY MORE. A correct answer flashes the board,
// says the sentence, and slides into the next round on its own after
// `advanceMs`. A child never has to dismiss anything between rounds, which is
// both fewer taps and one less decision.
// ---------------------------------------------------------------------------
export const CORRECT = {
  // How long the correct pill stays green before the next round builds.
  //
  // ABOUT A SECOND: long enough to read the green pill and watch a little of the
  // confetti land, short enough that it never feels like waiting. The result
  // voice is now a single number word, so this no longer has to cover a three-
  // clip sentence.
  advanceMs: 1000,
  // The burst of confetti.
  confettiCount: 22,
  // A widening ring from the answered pill, so the tap has a visible
  // consequence.
  ringColor: 0x34d399,
  ringScaleFrom: 1,
  ringScaleTo: 2.1,
  ringMs: 520,
  // The board dips briefly on the way to the next round, hiding the swap.
  fadeMs: 190,
};

// ---------------------------------------------------------------------------
// COMPLETION SCREEN.
// ---------------------------------------------------------------------------
export const COMPLETE = {
  depth: 20,
  panelY: 540,
  panelW: 620,
  panelH: 660,
  panelRadius: 56,
  panelColor: 0xffffff,
  panelAlpha: 0.94,
  popMs: 380,
  popFromScale: 0.7,
  popEase: 'Back.easeOut',

  emojiY: -238,
  emojiSize: '104px',
  emoji: '\uD83D\uDC1A\uD83C\uDFC6',

  titleY: -124,
  titleSize: '48px',
  titleColor: '#1e293b',
  title: 'Reef treasure collected!',

  subtitleY: -46,
  subtitleSize: '28px',
  subtitleColor: '#64748b',
  subtitleTemplate: (stars, total) => `You earned ${stars} out of ${total} stars`,

  meterY: 12,
  meterW: 300,
  meterH: 20,
  meterRadius: 10,
  meterTrackColor: 0xe2e8f0,
  meterFillColor: 0xfbbf24,
  meterTextColor: '#334155',
  meterTextSize: '24px',

  buttonGapY: 158,
  buttonFontSize: '32px',
  buttonPaddingX: 30,
  buttonPaddingY: 18,
  buttonText: '#ffffff',
  replayLabel: '\uD83D\uDD01 Play again',
  replayTop: 0x2dd4bf,
  replayBottom: 0x14b8a6,
  homeLabel: '\uD83C\uDFE0 Back home',
  homeTop: 0x38bdf8,
  homeBottom: 0x0ea5e9,
  buttonShadowDrop: 8,
  buttonShadowAlpha: 0.15,
  buttonOffsetX: 152,
};

// ---------------------------------------------------------------------------
// VOICE + SFX. All clips are pre-recorded (see voice.js / assets.js) — the
// React version already replaced speechSynthesis, and TTS is never used here.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// START SCREEN — the fullscreen instructions card shown before the first round.
//
// It is a single image scaled to COVER the canvas (so it never letterboxes
// inside a differently-shaped viewport), with the play button drawn on top
// towards the bottom. The welcome voice line plays over it.
// ---------------------------------------------------------------------------
export const START_SCREEN = {
  // Must match the IMAGES keys in assets.js.
  imageKey: 'startScreen',
  buttonKey: 'playButton',

  // Above every play surface: the round, the slider and the answers are all
  // built underneath and only revealed when this is dismissed.
  depth: 300,
  buttonDepth: 301,

  // The play button's centre, as a fraction of the canvas height from the TOP.
  // Sized to sit in the clear band at the bottom of the instruction card.
  buttonYFrac: 0.86,
  // Button height in internal px; the width follows the art's aspect ratio.
  buttonHeight: 150,

  // A gentle attention pulse on the button, so it reads as the thing to press.
  pulseScale: 1.06,
  pulseMs: 900,
  // A soft drop shadow behind the button, so it lifts off the busy card art.
  shadowDrop: 10,
  shadowAlpha: 0.3,
  shadowBlurPx: 26,

  // Fade-out when Play is tapped, before the first round becomes visible.
  fadeMs: 380,

  // The welcome line, played as soon as the start screen appears.
  voiceKey: 'introVoice',
  voiceVolume: 0.95,
};

// ---------------------------------------------------------------------------
// VOICE — the in-round spoken lines.
// ---------------------------------------------------------------------------
export const VOICE = {
  prompt: 0.95,
  result: 0.95,
  wrong: 0.9,
  completion: 1,
};

export const SFX = {
  tapKey: 'pop1',
  tapVolume: 0.6,
  bgMusicVolume: 0.22,
};

// ---------------------------------------------------------------------------
// CONFETTI — one burst per correct answer, one larger at the end.
// ---------------------------------------------------------------------------
export const CONFETTI = {
  depth: 45,
  countComplete: 60,
  colors: [0x5eead4, 0x38bdf8, 0xa78bfa, 0xfcd34d, 0xfb7185],
  sizeMin: 6,
  sizeMax: 12,
  fallMinMs: 1200,
  fallMaxMs: 2400,
  driftMaxPx: 120,
  spinMaxDeg: 540,
  // SPAWNED ABOVE THE CANVAS, not part-way down it. A negative fraction of the
  // height means every piece starts off-screen and falls IN from the top edge,
  // which is what makes it read as confetti rather than as pieces appearing
  // mid-air. The spread keeps the burst from looking like a single line.
  spawnYAboveMul: -0.08,
  spawnYSpreadPx: 90,
  // Horizontal band the pieces are released across, as fractions of the width.
  spawnXMinFrac: 0.08,
  spawnXMaxFrac: 0.92,
};

// One aggregate, so a future live-tuning panel can read the whole config.
export const TUNING = {
  SKY,
  BUBBLES,
  FISH,
  SEA_FLOOR,
  HUD,
  OLLIE,
  SLIDER,
  ANSWERS,
  FEEDBACK,
  CORRECT,
  COMPLETE,
  START_SCREEN,
  VOICE,
  SFX,
  CONFETTI,
};
