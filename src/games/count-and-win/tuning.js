// tuning.js
// Count & Win! (Harvest Challenge) — THE TUNING FILE.
//
// Every adjustable number the scene reads lives here, so the whole game can be
// re-laid-out and re-timed by eye without touching GameScene.js. Nothing here is
// stateful and it imports nothing, so saving it is always safe.
//
// Coordinates are INTERNAL pixels on the shared 720x1080 portrait canvas (see
// DEFAULT_BASE_RESOLUTION in @/phaser/config). x = 0 is the left edge, y = 0 the
// top, (360, 540) is the centre.
//
// THE VERTICAL BUDGET, checked arithmetically top to bottom. Panels now hold
// THREE rows, because the pieces are big and there are five to a row:
//
//   HUD row           y  40    (pill h 44 →  18.. 62)
//   progress dots     y  80    (r 4      →  76.. 84)
//   ┌ HERO card         96..282   (h 186)
//   │  upper row         96..222   farmer (left) · number + tally (right)
//   │  prompt band      226..278   the ONE sentence
//   └
//   orchard panel      296..606   (h 310)
//   basket panel       618..928   (h 310)
//   feedback toast    y 952    (h ~46    → 929..975)
//   check button      y 1020   (h 62 + shadow 6 → 985..1053)
//   bottom margin                 1053..1080
//
// A panel's 310px is: itemsInsetTop (40) + 3 rows of 80 plus 2 x 8 gaps (256) =
// 296, leaving a 14px bottom margin.
//
// Horizontally the hero card and BOTH panels share the same rails (PANEL.left ..
// PANEL.right), which is what makes the page read as one column.

// ---------------------------------------------------------------------------
// START — the instruction screen shown once before the game begins.
//
// Full-screen guide art with the Play button near the bottom. The guide is drawn
// with a COVER fit, so a different-aspect instruction sheet still fills the canvas
// (cropping rather than letterboxing); at its native 1024x1536 it fills exactly,
// with no crop at all.
// ---------------------------------------------------------------------------
export const START = {
  depth: 10,
  guideImageKey: 'guide',
  playImageKey: 'playButton',

  // A brief fade so the handover from the loader is not a hard cut.
  fadeInMs: 320,
  fadeColor: 0x0b1e33,

  // The button's HEIGHT is tuned; its width follows the art's aspect (550x200), so
  // it is never squashed. 104 tall = 286 wide, which is big enough for a four-year
  // -old to hit confidently without dominating the guide's artwork.
  playHeight: 104,
  // Distance from the BOTTOM edge. The guide's own bottom area is left clear in
  // the artwork, so the button sits in that space rather than over its content.
  playBottomInset: 34,
  // A slow "come play" bob, so it reads as the interactive thing on the screen
  // before the child has touched anything. Same idea as mama-birds-eggs' StartScene.
  bobPx: 8,
  bobMs: 900,
  // Press feedback: the button dips and dims slightly, then the scene advances.
  pressScale: 0.94,
  pressMs: 90,
  // The scene waits this long after the press before starting the game, so the
  // press animation is actually SEEN rather than replaced instantly by the reveal.
  handoverMs: 140,

  // The intro narration. It is a one-shot voice track, NOT the music bed: the
  // looping bed must not start until the child has tapped Play.
  introVolume: 0.95,
  // A failed autoplay is expected (browsers block audio before a gesture). The
  // scene retries on the first pointerdown instead of showing an error the child
  // cannot act on.
  retryIntroOnTouch: true,
};

// ---------------------------------------------------------------------------
// BACKDROP — a painted meadow image, cover-fitted to the canvas.
//
// The hand-painted sky gradient that used to be here survives only as the
// FALLBACK, painted when the texture is missing (a failed download should not
// leave a bare canvas). See SKY.fallback* and buildBackdrop().
// ---------------------------------------------------------------------------
export const BACKGROUND_COLOR = '#9FD8E8';

export const SKY = {
  // Loaded from assets.js (IMAGES.background).
  imageKey: 'background',
  // The cover fit is computed at runtime from the art's own aspect, so nothing
  // here has to know how wide the painting is: scale = max(W/artW, H/artH). That
  // fills the canvas and crops whatever overflows, which preserves the painting's
  // full vertical composition instead of letterboxing it.
  //
  // A very slight darkening, so the white HUD text and the white cards keep their
  // contrast over a pale pastel meadow.
  scrimColor: 0x0b1e33,
  scrimAlpha: 0.06,

  // THE FALLBACK, painted only when the image is missing.
  fallbackTop: 0x38bdf8,
  fallbackMid: 0x7dd3fc,
  fallbackBottom: 0xecfccb,
  fallbackMidStop: 0.55,
};

// Decorative only, behind everything. TWO clouds, because the meadow painting
// already carries its own scenery — more would fight it.
export const DECOR = {
  depth: -20,
  clouds: [
    { xFrac: 0.085, yFrac: 0.045, size: '50px', driftPx: 20, driftMs: 6000 },
    { xFrac: 0.9, yFrac: 0.15, size: '40px', driftPx: -18, driftMs: 8000 },
  ],
};

// ---------------------------------------------------------------------------
// HUD — the star pill (left), the round readout + dots (centre), mute (right).
//
// THERE IS NO HOME BUTTON AND NO TITLE. Home lives outside the canvas in
// GamePage.jsx, so drawing one here was a duplicate; the title restated the game
// the child had just tapped. The star pill stays because it is live run data.
// ---------------------------------------------------------------------------
export const HUD = {
  depth: 40,
  y: 40,
  muteX: 660,
  readoutX: 360,
  roundSize: '26px',
  roundColor: '#ffffff',
  roundTemplate: (current, total) => `Round ${current} of ${total}`,
  // A soft shadow under the white text so it stays legible over the pale meadow.
  // Phaser's setShadow is (x, y, colour, blur) — there is no alpha argument, so the
  // strength is carried by the colour's own opacity plus the blur.
  roundShadowColor: 'rgba(12,74,110,0.55)',
  roundShadowBlur: 0,
  roundShadowOffsetY: 2,
  // The star pill: "⭐ 3/10". Measured from the WIDEST possible label (10/10) so
  // the pill never resizes as stars are earned.
  starX: 96,
  starEmoji: '\u2B50',
  starEmojiSize: '24px',
  starTextSize: '20px',
  starTextColor: '#0c4a6e',
  starPadX: 14,
  starPadY: 9,
  starEmojiGap: 7,
  starRadius: 22,
  starFill: 0xffffff,
  starFillAlpha: 0.94,
  starShadowDrop: 4,
  starShadowAlpha: 0.16,
  // The 10 progress dots, centred on the readout.
  dotsYOffset: 40,
  dotRadius: 4,
  dotGapPx: 17,
  dotDoneColor: 0xffffff,
  dotUpcomingColor: 0xffffff,
  dotUpcomingAlpha: 0.32,
  dotCurrentColor: 0xfde047,
  dotPulseScale: 1.6,
  dotPulseMs: 900,
};

// ---------------------------------------------------------------------------
// HERO — ONE card holding the farmer, the number and the single prompt.
// ---------------------------------------------------------------------------
export const HERO = {
  depth: 14,
  y: 189,
  h: 186,
  radius: 30,
  fill: 0xffffff,
  fillAlpha: 0.94,
  shadowDrop: 6,
  shadowAlpha: 0.16,
  // A soft top light, so the card reads as a raised surface.
  sheenColor: 0xffffff,
  sheenAlpha: 0.5,
  sheenH: 52,

  // --- the upper row: farmer | number ---
  //
  // THE ROW IS SPLIT 40/60, not down the middle: the number block carries a big
  // numeral AND a two-row tally, so it needs more width than the character does.
  // farmerCx 160 and numberCx 508 each sit in the middle of their own share
  // (0..320 and 320..672) rather than both crowding the divider.
  upperTop: 92,
  upperH: 130,

  // THE FARMER IS PAINTED ART (assets.js IMAGES.farmer), a 360x450 portrait
  // cut-out. Its HEIGHT is tuned and its WIDTH follows the art's own aspect, so a
  // differently-shaped farmer is never squashed — the same rule the basket uses.
  //
  // 116 tall (145 wide) centred on y 162 spans 104..220, comfortably inside the
  // 92..222 row with 12px above and below — enough that the idle bob cannot clip.
  farmerImageKey: 'farmer',
  farmerCx: 160,
  farmerCy: 162,
  farmerHeight: 116,

  // The spotlight, as two concentric discs so it has a soft edge rather than a
  // hard rim. Sized from the ART's own box in buildHero, then multiplied by these,
  // so swapping the art keeps the glow proportional to it.
  farmerHaloWScale: 0.94,
  farmerHaloColor: 0xffffff,
  farmerHaloAlpha: 0.95,
  farmerHaloOuterScale: 1.3,
  farmerHaloOuterAlpha: 0.5,

  // -------------------------------------------------------------------------
  // SPEAKING HIGHLIGHT — what happens behind him while the prompt audio plays.
  //
  // REBUILT after a screenshot showed the first attempt failing badly: a large grey
  // disc with a hard rim that overflowed the card and read as a smudge. Three things
  // were wrong and all three are fixed here.
  //
  //   1. COLOUR. Navy was picked to read as "a shadow", but on a pastel card with a
  //      pink and orange palette it matched nothing and looked like dirt. It is WARM
  //      AMBER now — the same family as the streak badge and the prompt band — so it
  //      reads as light coming off the character rather than something spilled on him.
  //   2. SIZE. It was 1.34x the spotlight, so it spilled into the card's corner. It
  //      now hugs the spotlight at 1.04x and builds its softness OUTWARD in strokes.
  //   3. SHAPE. A filled disc with a single hard outline is a flat shape. N
  //      concentric strokes, each wider and fainter, give a real glow that fades to
  //      nothing at its edge.
  // -------------------------------------------------------------------------
  speakGlowColor: 0xfbbf24,
  // Alpha of the INNERMOST stroke. Each successive ring is `falloff` times fainter,
  // which is what turns a stack of circles into a gradient.
  speakGlowAlpha: 0.5,
  speakGlowRings: 5,
  // Thickness of the innermost stroke; outer rings are thicker so the glow spreads
  // rather than drawing five visible hairlines.
  speakGlowStrokeW: 4,
  speakGlowStrokeGrow: 2.4,
  // How much fainter each ring is than the one inside it.
  speakGlowFalloff: 0.62,
  // Spacing between rings, as a fraction of the spotlight radius.
  speakGlowSpread: 0.055,
  // The glow starts just OUTSIDE the white spotlight (1.04x) so it never sits on his
  // silhouette as a dirty wash.
  speakGlowBaseScale: 1.04,
  // One breath of the pulse, in ms. 620 is roughly 1.6 beats a second — animated
  // without looking like a heartbeat monitor.
  speakPulseMs: 620,
  // How far the glow grows at the peak of each pulse. Small on purpose: the glow
  // should breathe, not throb.
  speakPulseScale: 1.07,
  // Fade in/out when speech starts and stops, so the glow never snaps on mid-frame.
  speakFadeMs: 140,
  // The talk-again hint, in the same amber family so it belongs to the highlight.
  speakHint: '\uD83D\uDD0A',
  speakHintSize: '18px',
  speakHintAlpha: 0.7,
  speakHintColor: '#b45309',
  // The hint bobs gently, so it is noticed without competing with the pulse.
  speakHintBobPx: 3,
  speakHintBobMs: 1400,

  // The idle: bob, tilt and a scale breath, each on its OWN period so the loops
  // never line up and he never looks like he is ticking.
  //
  // `farmerBaseScale` is stored on the scene from the art's real height, and EVERY
  // scale tween multiplies it. A bare `scale: 1.03` would snap the art back to its
  // native 450px height on the first frame — the classic way a sized sprite looks
  // like its size setting is ignored.
  farmerBobPx: 5,
  farmerBobMs: 3000,
  farmerTiltDeg: 3,
  farmerTiltMs: 3800,
  farmerBreatheScale: 1.04,
  farmerBreatheMs: 2600,
  farmerShakeDeg: 6,
  farmerShakeMs: 360,

  // A vertical hairline between the two halves, which is what makes them read as
  // a pair rather than two things that happen to be near each other.
  dividerX: 320,
  dividerInsetY: 26,
  dividerW: 2,
  dividerColor: 0xfbcfe8,

  // --- the right half: the number and its tally ---
  //
  // Centred on 508, the middle of the 320..672 share, with the divider at 320.
  // The numeral sits at y 148 and its two dot rows at y 200, which is the visual
  // centre of the 92..222 row rather than its top.
  numberCx: 508,
  numberSizeNumeral: '58px',
  numberSizeWord: '40px',
  numberColor: '#db2777',
  numberY: 148,
  // The tally: 5 + 5 hollow/filled dots under the number.
  dotsPerRow: 5,
  dotRadius: 7,
  dotGapPx: 7,
  dotsRowGapPx: 8,
  dotsY: 200,
  dotFilledColor: 0xf472b6,
  dotEmptyColor: 0xffffff,
  dotEmptyBorderColor: 0xfbcfe8,
  dotEmptyBorderW: 2,

  // --- the prompt band ---
  promptTop: 226,
  promptBottom: 278,
  promptInsetX: 14,
  promptRadius: 22,
  promptFill: 0xfff7ed,
  promptBorderColor: 0xfed7aa,
  promptBorderW: 2,
  promptSize: '24px',
  promptColor: '#7c2d12',
  promptWrapInset: 30,
  // THE NUMBER IS THE HIGHLIGHT of the prompt: the single piece a child's eye
  // should land on. It is drawn larger than the sentence, in the same pink as the
  // hero numeral, with a white outline so it separates from the band AND from the
  // text either side of it.
  promptValueSizeNumeral: '40px',
  promptValueSizeWord: '32px',
  promptValueColor: '#db2777',
  promptValueOutlineColor: '#ffffff',
  promptValueOutlineW: 5,
  // Gap either side of the number. Wider than a normal space, so the enlarged
  // value does not crowd the words.
  promptValueGapPx: 9,
  // The "the count is wrong" substitution. Same band geometry, different colours,
  // so nothing moves on screen when a check fails.
  promptWrongFill: 0xffe4e6,
  promptWrongBorder: 0xfda4af,
  promptWrongColor: '#be123c',
  promptWrongText: "Let's fix the count!",

  // The 🔥 streak badge, anchored to the TOP-RIGHT CORNER of the farmer's box —
  // not on his face, which is where an offset from his centre landed.
  // Anchored to the top-RIGHT of the art's box rather than off its centre, which
  // is where an offset from the centre landed on his face.
  streakMin: 2,
  streakBadgeOffsetX: 52,
  streakBadgeOffsetY: -44,
  streakBadgeSize: '18px',
  streakBadgeFill: 0xfb923c,
  streakBadgeText: '#ffffff',
  streakBadgePadX: 10,
  streakBadgePadY: 5,
  streakBadgeRadius: 14,
};

// ---------------------------------------------------------------------------
// PANEL — the Orchard (drawn) and the Basket (painted art).
//
// THE BASKET'S BODY IS NOW AN IMAGE. The flat lime rounded rect, its amber rim and
// its inner hairline are all gone; what is left on top of the art is the label
// chip and the drag-over highlight ring.
//
// FIVE PIECES TO A ROW, so a panel holds three rows: the largest round has 14
// pieces (target 10 + up to 4 decoys), and 5 + 5 + 4 needs three.
// ---------------------------------------------------------------------------
export const PANEL = {
  // Above the backdrop and below the items (ITEM.depth 20), so a piece draws on
  // top of its panel and the panels draw on top of the meadow.
  depth: 10,
  // The shared horizontal rails, used by the hero card AND both panels.
  left: 24,
  right: 696,
  orchardTop: 296,
  basketTop: 618,
  h: 310,
  radius: 32,
  borderW: 4,
  // A soft drop shadow, so each panel sits ON the meadow rather than in it.
  shadowDrop: 6,
  shadowAlpha: 0.14,
  // An inner hairline, which is what makes the drawn orchard look drawn rather
  // than blocked in. The basket's art provides its own edge, so it has none.
  innerInset: 8,
  innerW: 2,
  innerAlpha: 0.3,
  // Orchard: translucent white with a white rim, so the fruit reads as laid out on
  // a pale tray over the meadow.
  orchardFill: 0xffffff,
  orchardFillAlpha: 0.34,
  orchardBorder: 0xffffff,
  orchardBorderAlpha: 0.85,

  // --- the basket art ---
  // Loaded from assets.js (IMAGES.basket). Scaled to the panel's WIDTH by default;
  // if that would overflow the panel vertically it is switched to a height fit.
  // The fit is computed at runtime from the texture's own aspect, so swapping in
  // different art needs no tuning change.
  basketImageKey: 'basket',
  // A soft dark halo behind the art, so the basket separates from the meadow.
  basketHaloColor: 0x0b1e33,
  basketHaloAlpha: 0.12,
  basketHaloSpreadPx: 10,
  // The basket's content area as a FRACTION of the drawn art's box: the pieces
  // sit in the upper two-thirds, which is the open mouth of a basket rather than
  // its shadowed base. These are the one set of numbers to nudge if the art is
  // ever replaced with a differently-proportioned basket.
  // 0.05..0.97 rather than a tidier 0.12..0.90: the dish is shallow, and the
  // narrow band only left 203px, which is two rows. The "all fourteen in the
  // basket" case needs three, so the content is allowed to use nearly the whole
  // art box — the top row then reads as fruit mounded above the rim, which is what
  // a full basket looks like anyway.
  basketContentInsetXFrac: 0.14,
  basketContentTopFrac: 0.05,
  basketContentBottomFrac: 0.97,

  // The drop highlight: a bright ring that appears while a piece is dragged over
  // this panel, so the child can see where it will land. The orchard uses its own
  // border; the basket needed one because its art has no drawn frame.
  highlightW: 5,
  highlightInset: 4,
  orchardHighlight: 0xfde047,
  basketHighlight: 0xf59e0b,
  highlightAlpha: 0.95,
  // The basket's ring is drawn on the rounded rect that wraps the art, so it needs
  // a radius of its own (the art is not a rounded rect).
  basketHighlightRadius: 28,

  // The label chip in the top-left corner.
  chipOffsetX: 16,
  chipOffsetY: 13,
  chipPadX: 13,
  chipPadY: 6,
  chipRadius: 15,
  chipFill: 0xffffff,
  chipAlpha: 0.95,
  chipShadowDrop: 3,
  chipShadowAlpha: 0.16,
  chipTextSize: '18px',
  chipTextColor: '#475569',
  orchardLabel: '\uD83C\uDF33 Orchard',
  basketLabelTemplate: (count) => `\uD83E\uDDFA Basket: ${count}`,
  // The empty-state hint, centred in the panel's content area.
  emptyTextOrchard: 'All picked!',
  emptyTextBasket: 'Drag them here!',
  emptySize: '21px',
  emptyColorOrchard: '#ffffff',
  emptyColorBasket: '#5b3a1a',
  // Where the item grid starts inside a panel.
  itemsInsetTop: 40,
  itemsInsetX: 18,
  // The two wrong-answer nudges (see nudgePanel).
  pulseScale: 1.02,
  pulseMs: 900,
  shakePx: 8,
  shakeMs: 400,
};

// ---------------------------------------------------------------------------
// ITEM — one harvest piece.
//
// FOUND PIECES IN ONE ROW, and big ones: a 112 x 80 card with a 52px emoji. Five
// across is 5 x 112 + 4 x 10 = 600, inside the 636px of usable panel width.
//
// The card is WIDER THAN IT IS TALL on purpose — it buys emoji size without
// eating the vertical budget three rows need, and a wide rotation keeps the
// neighbouring hit targets apart (see the tilt note below).
// ---------------------------------------------------------------------------
export const ITEM = {
  depth: 20,
  // 72 tall, not 80: the basket art is a wide, shallow dish (720x295), and when it
  // is fitted to the panel width it leaves only ~240px of usable mouth height. A
  // child CAN drag all fourteen pieces in (and then be told "too many!"), which
  // needs three rows: 3 x 72 + 2 x 8 = 232, inside those 240. At 80 it would be
  // 256 and the top row would pile up over the rim.
  tileW: 112,
  tileH: 72,
  gapX: 10,
  gapY: 8,
  // THE WHOLE CARD IS THE DRAG TARGET — there is no separate hit rect any more,
  // so the visual and the target cannot disagree. The tilt is capped at 6 degrees
  // in levels.js because a rotated card's bounding box grows: 112*cos6 + 80*sin6
  // = 119.7px on a 122px pitch (112 + 10), which still leaves a clear gap. A
  // taller or wider card would need the cap lowered to match.
  emojiSize: '52px',
  // Emoji glyphs sit taller than their measured ascent, so the texture box is
  // grown vertically or the top of the glyph is clipped.
  emojiPadY: 7,
  // The rounded card behind the emoji, with a shadow under it so the piece reads
  // as a physical object a child can pick up.
  cardFill: 0xffffff,
  cardAlpha: 0.95,
  cardRadius: 20,
  shadowDrop: 4,
  shadowAlpha: 0.18,
  // Motion.
  flyMs: 220,
  flyEase: 'Cubic.easeOut',
  landScale: 1.14,
  landMs: 180,
  returnMs: 200,
  // While being dragged: the clone is bigger than the piece it came from, so it is
  // unambiguous which object the finger has hold of, and the source dims.
  liftScale: 1.18,
  liftDepth: 80,
  sourceAlpha: 0.28,
};

// ---------------------------------------------------------------------------
// DROP — the drag gesture itself.
// ---------------------------------------------------------------------------
export const DROP = {
  // A press must travel this far before Phaser calls it a DRAG. Below the
  // threshold the gesture stays a TAP, so both inputs work from one target and a
  // small child who taps instead of dragging is never punished.
  dragThresholdPx: 8,
  // A release this far outside a panel still counts as that panel.
  snapMarginPx: 34,
  // Set for a moment after a drag resolves. Phaser dispatches pointerup to every
  // interactive object under the finger, and that pointerup arrives AFTER
  // dragend — without this lock the drop would be applied twice.
  pointerLockMs: 90,
};

// ---------------------------------------------------------------------------
// FEEDBACK — the "Add 2 more!" / "Too many! Take out 1" toast.
// ---------------------------------------------------------------------------
export const FEEDBACK = {
  depth: 44,
  y: 952,
  padX: 24,
  padY: 10,
  radius: 23,
  fontSize: '22px',
  overFill: 0xffedd5,
  overText: '#c2410c',
  shortFill: 0xe0f2fe,
  shortText: '#0369a1',
  showMs: 2600,
  popMs: 220,
  popFromScale: 0.85,
  shadowDrop: 4,
  shadowAlpha: 0.16,
};

// ---------------------------------------------------------------------------
// CHECK BUTTON — "Check my basket! ✅".
// ---------------------------------------------------------------------------
export const CHECK = {
  depth: 30,
  y: 1020,
  label: 'Check my basket! \u2705',
  fontSize: '28px',
  padX: 34,
  padY: 14,
  shadowDrop: 6,
  shadowAlpha: 0.22,
  topColor: 0xf472b6,
  bottomColor: 0xdb2777,
  textColor: '#ffffff',
  pressScale: 0.97,
};

// ---------------------------------------------------------------------------
// SUCCESS CARD — the between-rounds celebration.
//
// It KEEPS a Next button, unlike Which Number's auto-advance: this card is where
// "You counted three apples" is read, so it is the teaching moment.
// ---------------------------------------------------------------------------
export const SUCCESS = {
  depth: 60,
  dimColor: 0x0b1e33,
  dimAlpha: 0.34,
  panelY: 540,
  panelW: 560,
  panelH: 450,
  panelRadius: 44,
  panelFill: 0xffffff,
  panelAlpha: 0.98,
  panelShadowDrop: 10,
  panelShadowAlpha: 0.22,
  popMs: 320,
  popFromScale: 0.72,
  popEase: 'Back.easeOut',
  emojiY: -152,
  emojiSize: '88px',
  titleY: -62,
  titleSize: '40px',
  titleColor: '#f59e0b',
  lineY: 6,
  lineSize: '24px',
  lineColor: '#64748b',
  lineWrapInset: 30,
  buttonY: 118,
  buttonText: '#ffffff',
  nextLabel: 'Next round \u27A1\uFE0F',
  nextTop: 0x4ade80,
  nextBottom: 0x22c55e,
  lastLabel: 'See my results! \uD83C\uDFC6',
  lastTop: 0xfbbf24,
  lastBottom: 0xf59e0b,
  buttonFontSize: '28px',
  buttonPadX: 30,
  buttonPadY: 15,
  buttonShadowDrop: 6,
  buttonShadowAlpha: 0.2,
};

// ---------------------------------------------------------------------------
// COMPLETION SCREEN — the results card.
// ---------------------------------------------------------------------------
export const COMPLETE = {
  depth: 70,
  dimColor: 0x0b1e33,
  dimAlpha: 0.5,
  panelY: 540,
  panelW: 620,
  panelH: 630,
  panelRadius: 48,
  panelFill: 0xffffff,
  panelAlpha: 0.97,
  panelShadowDrop: 12,
  panelShadowAlpha: 0.26,
  popMs: 380,
  popFromScale: 0.74,
  popEase: 'Back.easeOut',
  emojiY: -216,
  emojiSize: '96px',
  emoji: '\uD83C\uDFC6',
  titleY: -112,
  titleSize: '40px',
  titleColor: '#1e293b',
  titleWrapInset: 30,
  subtitleY: -42,
  subtitleSize: '24px',
  subtitleColor: '#64748b',
  meterY: 16,
  meterW: 320,
  meterH: 20,
  meterRadius: 10,
  meterTrackFill: 0xe2e8f0,
  meterFill: 0xfbbf24,
  meterTextGapX: 18,
  meterTextSize: '22px',
  meterTextColor: '#334155',
  buttonY: 148,
  buttonOffsetX: 152,
  buttonFontSize: '28px',
  buttonPadX: 28,
  buttonPadY: 16,
  buttonText: '#ffffff',
  buttonShadowDrop: 6,
  buttonShadowAlpha: 0.18,
  replayLabel: '\uD83D\uDD01 Play again',
  replayTop: 0xf472b6,
  replayBottom: 0xdb2777,
  homeLabel: '\uD83C\uDFE0 Back home',
  homeTop: 0x38bdf8,
  homeBottom: 0x0284c7,
};

// ---------------------------------------------------------------------------
// VOICE + SFX.
//
// TTS is never used in these Phaser games, so the prompt is PRINTED. The one
// thing that stays audio is the basket COUNT, which chains the shared
// pre-recorded number-word clips — that is the counting scaffold.
// ---------------------------------------------------------------------------
export const VOICE = {
  // The spoken question: "Farmer Finn needs" + number word + item. Spoken on every
  // round start, and again whenever the child re-asks (see GameScene).
  prompt: 0.95,
  // The running count, said as each piece lands. Slightly quieter than the prompt
  // so a rapid run of drops does not dominate the mix.
  count: 0.9,
};

export const SFX = {
  // PICKING UP a piece (drag start).
  popKey: 'pop1',
  popVolume: 0.5,
  // PLACING a piece in a basket or the orchard. This was `pop2` back when `pop2`
  // was actually the round-complete JINGLE, so every piece landing played a fanfare.
  // It is a different, lighter pop from the same shared bank now, and the fanfare
  // is reserved for successKey.
  dropKey: 'pop2',
  dropVolume: 0.45,
  // A correct Check — the whole round finished, so this is the one place the tune
  // belongs.
  successKey: 'success',
  successVolume: 0.75,
  wrongKey: 'wrong',
  wrongVolume: 0.7,
  bgMusicVolume: 0.24,
};

// ---------------------------------------------------------------------------
// CONFETTI — one burst per successful round, one larger at the end.
// ---------------------------------------------------------------------------
export const CONFETTI = {
  depth: 50,
  countRound: 26,
  countStreak: 48,
  streakForBigBurst: 3,
  countComplete: 76,
  colors: [0xff6fa5, 0xffd93d, 0x6bcb77, 0x4fc3f7, 0x9b5de5, 0xff9f45],
  sizeMin: 6,
  sizeMax: 12,
  fallMinMs: 1200,
  fallMaxMs: 2500,
  driftMaxPx: 120,
  spinMaxDeg: 540,
  // Spawned ABOVE the canvas, so every piece falls IN from the top edge.
  spawnYAboveMul: -0.08,
  spawnYSpreadPx: 90,
  spawnXMinFrac: 0.08,
  spawnXMaxFrac: 0.92,
};

// One aggregate, so a future live-tuning panel can read the whole config.
export const TUNING = {
  START,
  SKY,
  DECOR,
  HUD,
  HERO,
  PANEL,
  ITEM,
  DROP,
  FEEDBACK,
  CHECK,
  SUCCESS,
  COMPLETE,
  VOICE,
  SFX,
  CONFETTI,
};
