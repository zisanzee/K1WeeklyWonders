// tuning.js
// Comparing Quantities (Teddy's Picnic Adventure) — THE TUNING FILE.
//
// Every adjustable number the scene reads lives here, so the whole game can be
// re-laid-out and re-timed by eye without touching GameScene.js. Nothing here is
// stateful and it imports nothing, so saving it is always safe.
//
// Coordinates are INTERNAL pixels on the shared 720x1080 portrait canvas (see
// DEFAULT_BASE_RESOLUTION in @/phaser/config). x = 0 is the left edge, y = 0 the
// top, (360, 540) is the centre.
//
// THE LAYOUT, with the vertical budget checked arithmetically.
//
// NORMAL ROUND — ONE header row, Teddy beside the question:
//
//   progress dots    y  66   (r 4                →  62.. 70)
//   round line       y 104   (h 26               →  91..117)
//   ┌ header, one self-sizing row centred on y 204
//   │  teddy        x  52..156
//   │  bubble       x 172..692   (up to 2 lines), tail LEFT at the bear
//   └
//   basket cards      y 340..900   (h 560)
//   hint button       y 962   (h 52               → 936..988)
//   bottom margin                  988..1080
//
// "SAME" ROUND — TWO header rows, because Teddy's basket needs a place:
//
//   teddy+basket      y 140..292    teddy x 52..156, HIS BASKET x 186..414
//   bubble            y 303..469    FULL WIDTH, tail UP at the basket
//   basket cards      y 470..900   (h 430)
//
// WHY THE "SAME" ROUND STACKS. Three columns side by side was built and measured,
// and it was worse: with the basket stealing the middle, the bubble's text column
// fell to 244-314px and the longest prompt broke with a dangling "the" / "of"
// ending a line ("Which basket has the / same number of / watermelon slices as /
// mine?"). Broken text on the round whose sentence is already the hardest is not
// a trade worth making for a horizontal basket.
//
// NO TITLE. Removing "Teddy's Picnic Adventure!" returned 50px to the play area,
// and the cards are the thing a child actually needs to see.
//
// Horizontally the answer cards share one column with equal gutters, so the page
// reads as a single block rather than as scattered tiles.

// The canvas clear colour, so the single frame before the background is painted
// is not a bare canvas. Sampled from the artwork's own sky, so the very first
// frame already matches the image that replaces it.
export const BACKGROUND_COLOR = '#32B1FE';

// ---------------------------------------------------------------------------
// BACKDROP — a painted picnic park, not a gradient.
//
// This REPLACES the drawn 3-stop sky from the React original AND the emoji sky
// decorations (two clouds, sparkles, a sun, a balloon). The artwork already
// contains clouds, trees, a hill line, a fence and a picnic blanket, so emoji
// clouds drifting over painted clouds read as two backgrounds at once.
//
// COVER fit: `scale = max(W/artW, H/artH)`. It fills the canvas and crops the
// overflow instead of letterboxing. The current art is exactly 2:3, the same
// shape as the 720x1080 canvas, so nothing is cropped today — but a replacement
// of a different shape still fills the screen rather than leaving bars.
// ---------------------------------------------------------------------------
export const BACKGROUND_ART = {
  // Must match the IMAGES key in assets.js.
  imageKey: 'background',
  // Behind every other layer.
  depth: -30,
};

// ---------------------------------------------------------------------------
// HUD — progress dots, round readout, mute.
//
// THERE IS NO TITLE ANY MORE. "Teddy's Picnic Adventure!" restated what the game
// card already said, cost a whole 50px row that the play area needed, and pushed
// every other element down. The character, his basket and the question say what
// the game is far better than a heading did.
//
// THERE IS ALSO NO HOME BUTTON AND NO STAR BAR. Home lives outside the canvas in
// GamePage.jsx, so drawing one here would be a duplicate; the star total is shown
// on the success and completion cards, which is where a child looks for it.
// ---------------------------------------------------------------------------
export const HUD = {
  depth: 40,
  y: 40,
  muteX: 664,
  // Fredoka over a pale sky needs a shadow to hold contrast.
  shadowColor: 'rgba(12,74,110,0.45)',
  shadowOffsetY: 2,

  // The round readout is now the top-most line of the content column, sitting
  // just under the dots.
  roundLineY: 104,
  roundLineSize: '26px',
  roundLineColor: '#ffffff',
  roundLineTemplate: (current, total) => `Round ${current} of ${total}`,
  numeralsTag: '\u00B7 Numbers round \uD83D\uDD22',
  // A stroke rather than a heavier shadow: Phaser's setShadow has no alpha
  // channel, so a shadow strong enough to read over a cloud also smears across
  // the plain sky.
  roundStroke: 'rgba(11,74,110,0.35)',
  roundStrokeWidth: 4,

  // The 12 progress dots, split by a hairline at the half mark.
  dotsY: 66,
  dotRadius: 4,
  dotGapPx: 17,
  dotDoneColor: 0xffffff,
  dotUpcomingColor: 0xffffff,
  dotUpcomingAlpha: 0.3,
  dotCurrentColor: 0xfde047,
  dotPulseScale: 1.5,
  dotPulseMs: 900,
  dividerW: 2,
  dividerH: 13,
  dividerColor: 0xffffff,
  dividerAlpha: 0.4,
  dividerGapPx: 8,
};

// ---------------------------------------------------------------------------
// TEDDY + PROMPT BUBBLE — who is asking, and what they are asking.
//
// Teddy is the character the child is answering, so he is drawn large rather
// than as an icon beside the sentence. The bubble sits directly under him with a
// small tail pointing back up.
// ---------------------------------------------------------------------------
export const TEDDY = {
  depth: 12,
  // Must match the IMAGES key in assets.js.
  imageKey: 'teddy',

  // THE ROW IS SELF-SIZING. There is no separate `teddyY` and `bubbleY`: the
  // scene measures the taller of the two and centres BOTH on this one line, so a
  // one-line question and a two-line question both sit correctly and neither can
  // drift into the other. `rowY` is the centre of that row.
  //
  // RAISED FROM 204 WITH THE ARTWORK, and 227 is not arbitrary: it lands the
  // bear's FEET on the same line as the bottom of his own basket (327.7) on a
  // "same" round, so the pair share a baseline instead of the bear floating
  // above it. It also clears the round readout above (which ends at 117) with
  // 9px to spare.
  rowY: 227,

  // Teddy occupies the LEFT column. His column is fixed width so the bubble's
  // left edge never moves between rounds.
  //
  // 104 keeps his frame at x 8..200 — clear of the canvas edge, and his INK ends
  // at ~170, so the transparent margin of the artwork supplies the breathing
  // room before the bubble.
  x: 104,

  // DRAWN HEIGHT of the whole image, in px. The image is ~0.951 as wide as it is
  // tall, so 201 tall draws 191 wide.
  //
  // WHY THIS AND NOT A WIDTH: the vertical direction is what is constrained on
  // this screen (round line above, card band below), and the artwork is portrait,
  // so height is the dimension a designer actually thinks in.
  //
  // IT IS THE HARDCEILING OF THE HEADER, not a taste value. The binding case is
  // a THREE-BASKET round, whose top card row starts at 419: 227 + 201/2 = 327,
  // leaving 92px of air. Anything past ~280 would start to crowd it. The other
  // limit is width — every px of bear is a px off the prompt's width, which is
  // why the sentence dropped from 23px to 21px (see textSize).
  drawH: 201,

  // A bob so he reads as alive while a question is on screen.
  bobPx: 5,
  bobMs: 2400,
  // A soft halo behind him, so he sits ON the painted park rather than floating
  // as a cut-out. An ELLIPSE, not the two circles a glyph needed: he is portrait,
  // so a circle either pokes out far above his head or leaves his feet bare.
  // Both are fractions of his drawn size.
  haloColor: 0xffffff,
  haloAlpha: 0.2,
  haloWFrac: 1.18,
  haloHFrac: 1.12,
  haloOuterScale: 1.34,
  haloOuterAlpha: 0.08,
  // The wrong-answer shake. Small and quick: it is a nudge, not a punishment.
  shakeDeg: 5,
  shakeMs: 320,
  shakeRepeats: 3,
  // The streak badge sits at his UPPER RIGHT — clear of the straw hat, and in
  // the gap between him and the bubble rather than over either. Fractions of his
  // drawn size, so it follows the artwork instead of a fixed pixel offset.
  streakBadgeXFrac: 0.52,
  streakBadgeYFrac: -0.46,
  streakBadgeSize: '20px',
  streakBadgeMin: 2,

  // THE BUBBLE occupies the column to the RIGHT of Teddy — that region is what it
  // is centred in, NOT the whole canvas.
  //
  // Centring on the canvas centre (360) was wrong: a wide prompt produced a bubble
  // starting at x≈84 and covering the bear completely. The bubble is centred in the
  // space Teddy leaves, so "centred" and "Teddy visible" are both true.
  // 222, not 176: the bear is twice as wide as the glyph was, so the region has
  // to start further right. This must AGREE with bubbleRegion()'s derived value
  // (TEDDY.x + drawn width / 2 + bubbleGapFromTeddy = 104 + 95.8 + 22 = 221.8),
  // which is the number the wrap width actually uses; keeping a second, smaller
  // value here would put the tail inside the bear.
  //
  // It leaves a 470px region — 426px of text after padding, enough for the
  // longest prompt in two lines at 21px (needs ~435px, so exactly two).
  bubbleLeft: 222,
  bubbleRight: 692,
  // Gap between Teddy's drawn edge and the bubble's region.
  bubbleGapFromTeddy: 22,
  bubblePaddingX: 22,
  bubblePaddingY: 16,
  bubbleRadius: 26,
  // A minimum height so a one-line question still reads as a bubble rather than
  // as a thin bar next to the bear.
  bubbleMinH: 76,
  bubbleColor: 0xffffff,
  bubbleAlpha: 0.98,
  bubbleDepth: 13,
  // A soft dark drop under the bubble, so it reads as lifting off the sky.
  bubbleShadowDrop: 6,
  bubbleShadowAlpha: 0.14,
  // The tail points LEFT at Teddy, out of the bubble's left edge.
  tailW: 22,
  tailH: 32,

  // 21px for the SENTENCE, DOWN FROM 23px. Not a preference: the bigger bear
  // pushed the bubble's left edge from 176 to 214, which narrowed the text column
  // from 484px to 456px, and the longest prompt ("...same number of watermelon
  // slices as mine?") needs 476px at 23px. At 21px it needs ~435px, so it holds
  // TWO lines — the limit that keeps the bubble from colliding with the cards.
  textSize: '21px',
  // THE KEYWORD IS THE THING A CHILD MUST READ, so it is drawn at this multiple
  // of the sentence size — 'more', 'fewer', 'same number' stand out from the
  // function words instead of being one more word in a line. 1.55x of 23px is
  // ~36px, which is large enough to read across a desk without the sentence
  // becoming unreadable next to it.
  keywordScale: 1.55,
  // Extra vertical room a keyword letter needs above/below the baseline, as a
  // fraction of its own size. The baked texture reserves this so a large keyword
  // never clips at the top or bottom of the bubble.
  keywordPadFrac: 0.22,
  // The tallest the sentence may occupy before it is scaled down. Two sentence
  // lines at 23px is 68px, plus 2x10 lead room = 88; the margin absorbs a
  // keyword that lands on a line of its own.
  bubbleMaxTextH: 120,

  // ---- ROUND TRANSITION ----------------------------------------------------
  //
  // A new round used to appear INSTANTLY on top of the old one: the moment the
  // success card was dismissed, every basket and the sentence swapped in place,
  // which read as a glitch rather than as a new question.
  //
  // Now the old round FADES AND DROPS OUT, there is a short beat of clear screen,
  // then the new prompt and baskets RISE IN. The gap is what makes it read as two
  // separate events instead of one cross-fade.
  // ---- THE SPEAKING HIGHLIGHT ----------------------------------------------
  //
  // While a prompt clip is playing, the halo BEHIND Teddy brightens and breathes
  // in time with the voice, so the child can see who is talking — the same cue a
  // picture book gives, and the reason "tap the bear to hear it again" needs no
  // words to explain.
  //
  // These multiply the halo's RESTING alpha, so the highlight always reads as
  // brighter than idle. At haloAlpha 0.2 the inner ring peaks at 0.44 — clearly
  // visible without becoming a white disc over his face.
  speakHaloAlphaMul: 2.2,
  speakHaloPulseMs: 380,
  // The outer halo moves further, so the two rings beat against each other rather
  // than blinking as one disc.
  speakHaloOuterAlphaMul: 2.6,
  speakHaloOuterPulseMs: 520,
  // A gentle swell on top of the alpha, so it is motion and not just brightness.
  speakHaloScale: 1.09,
  // THE LOWEST FRACTION OF THE PEAK each breath drops to.
  //
  // Without a floor the tween runs 0 -> peak -> 0 and the ring is only lit for an
  // instant per cycle: a flicker rather than a glow. 0.55 keeps it clearly lit for
  // the whole clip and just breathes inside that range.
  speakPulseFloor: 0.55,
  // How long the highlight takes to settle back down when the clip ends.
  speakSettleMs: 380,
  // The hit target for "tap the bear to hear it again". Bigger than his frame:
  // a small finger aiming at a bear beside a busy prompt should not have to land
  // exactly on him.
  replayHitPadFrac: 0.18,

  transitionOutMs: 220,
  transitionOutDropPx: 18,
  transitionGapMs: 90,
  transitionInMs: 300,
  transitionInRisePx: 26,

  // ---- "SAME" ROUND HEADER -------------------------------------------------
  // On a "same" round the header becomes TWO ROWS:
  //
  //   row 1   TEDDY  |  HIS BASKET        ← side by side, the bear and his basket
  //   row 2   the question, FULL WIDTH    ← so the sentence never has to wrap
  //                                         into a narrow column
  //
  // WHY NOT THREE COLUMNS side by side. That was built and measured, and it was
  // worse: with the basket stealing the middle, the bubble's text column fell to
  // 244-314px and the longest prompt broke with a dangling "the" / "of" ending a
  // line ("Which basket has the / same number of / watermelon slices as / mine?").
  // Broken text on the round whose sentence is already the hardest is not a
  // trade worth making for a horizontal basket, so the basket got its own row
  // next to the bear instead.
  // The bubble's LEFT edge on a stacked ("same") header. Same as the normal round,
  // so the wrap is the same 468px either way — that is the whole point of stacking
  // rather than squeezing the sentence into a narrow column.
  sameBubbleLeft: 172,
  // The bubble's CENTRE LINE on that row.
  //
  // THE TAIL IS THE THING THAT MUST CLEAR THE BASKET, not the bubble body. On this
  // header the tail points UP at the basket (see drawBubble), so the visible gap is
  // `bubbleTop - basketBottom - tailH`. At the old value the body cleared the
  // basket by 23px but the 32px tail reached straight through it.
  //
  // Basket bottom is now 322, so: body top 369 (gap 47), tail tip 346 — a real
  // 24px gap between the TAIL and the basket.
  sameBubbleRowY: 452,
  // How far above the body the UPWARD tail projects on a stacked header.
  //
  // Shorter than the sideways tail: it only has to read as a pointer, and every
  // pixel of it has to come out of the gap the basket and the bubble share.
  stackedTailH: 24,
  // The tallest the text may occupy on a "same" round. It gets a little more than
  // the normal round because three short lines fit here.
  sameBubbleMaxTextH: 130,

  // ---- PROMPT ALIGNMENT ----------------------------------------------------
  //
  // The prompt is centred, BOTH as a block and line-by-line inside the bubble.
  //
  // Centring changes the bubble's geometry, which is why it is a tuning value
  // rather than a flag inside the scene: a centred block only needs to be as wide
  // as its LONGEST line, so the bubble shrinks to that and is positioned by its
  // CENTRE, instead of stretching from a fixed left edge to a fixed right one.
  //
  // The consequence is that the bubble's width now varies per round. That is the
  // point — a short question ("Which number is bigger?") should not sit in a
  // bubble sized for the longest one.
  centrePrompt: true,
  // The narrowest a centred bubble may become, so a very short question still
  // reads as a speech bubble rather than a small chip.
  centredBubbleMinW: 380,
  textColor: '#334155',
  keywordColor: '#ec4899',
  partGapPx: 8,
  wrongText: 'Not quite! Try again \uD83D\uDCAA',
  wrongTextColor: '#ea580c',
};

// ---------------------------------------------------------------------------
// REFERENCE BASKET — "Teddy's basket", shown only on a "same" round so the
// child has something to match against.
// ---------------------------------------------------------------------------
// TEDDY'S BASKET — the middle column of a "same" round header.
//
// It sits DIRECTLY BESIDE Teddy, on the same centre line as him and the question,
// so the child reads it as "the bear, holding this, asking that". Previously it
// was a wide banner BELOW the bubble, which read as an unrelated exhibit and cost
// a whole band of vertical space.
//
// It is a PORTRAIT basket now, not a wide one: it must fit in the column between
// Teddy and the bubble, so it is tall enough to stack its pile in two rows.
export const REFERENCE = {
  depth: 13,
  // THE BASKET SITS BESIDE TEDDY ON HIS ROW, and the question gets the full width
  // underneath. This is the "same" round's own header (see
  // `sameRoundStackedHeader`): the bear and his basket read as a pair, and the
  // sentence never has to wrap into a narrow column.
  //
  // Its centre, on the row Teddy occupies.
  //
  // IT MUST START RIGHT OF TEDDY. At x=300 with a 504px width the basket spanned
  // 48..552 and covered the bear entirely. Teddy's right edge is 156, so the basket
  // starts clear of him and fills the rest of the row: x 184..688, centre 436.
  x: 436,
  // The CENTRE of the basket body. Spans y 132..322, clearing the round line
  // (ends 118) above and leaving room for the bubble below.
  y: 227,
  // The label sits ON the basket's top edge, centred — a name plate, exactly the
  // way the answer cards' rim works, so it costs no vertical space of its own.
  labelY: 143,
  label: "\uD83E\uDDF8 Teddy's basket",
  labelSize: '16px',
  labelColor: '#0e7490',
  labelPadX: 10,
  labelPadY: 3,
  // WIDE, because the pile runs ACROSS rather than in a column. The basket fills
  // the space right of Teddy: x 184..688 with the centre at 436.
  //
  // THE UNIVERSAL BASKET SIZE: 321 x 190 — IDENTICAL to an answer card.
  //
  // This is not two sizes that happen to match, it is ONE size used by both. The
  // scene reads CARDS.cardW / CARDS.cardH for the reference basket, so they cannot
  // drift apart.
  //
  // 321 x 190 is the largest size that satisfies every layout at once:
  //   321 = the widest two cards can be side by side inside the margins
  //   190 = solved from the fixed vertical chain on a "same" round, where this
  //         basket sits ABOVE the bubble and the cards still need two rows below:
  //           H <= (bandBottom - basketTop - bodyGap - bubbleH - gapPx) / 3
  //           H <= (940 - 132 - 47 - 166 - 22) / 3 = 191
  //
  // The old 504 x 216 was a wide banner: it could not be a card, so the two kinds
  // of basket looked unrelated. THE SIZE IS NOT REPEATED HERE — the scene reads
  // CARDS.cardW / CARDS.cardH directly, so there is exactly one place to change it.
  // NO COLOURS, RADIUS OR RIM HERE ANY MORE. Teddy's basket uses the SAME image as
  // an answer card (BASKET_ART below), so a separate teal palette / rim band would
  // be dead tuning that cannot affect anything.
  //
  // Above this many items the pile wraps to a second row. 5 is the widest row, so
  // 1-5 stay on one line and 6-10 become 5 + (1..5) centred beneath.
  maxColsPerRow: 5,
  // A CEILING, not a fixed size. The scene derives the real size from the row
  // length with wrappedPile(), because ten items across a fixed width must be
  // smaller than four.
  //
  // 58, not 46: at 46 the cap — not the basket — set the two-row size, so eight
  // items came out the SAME 46px as a four-item row and the extra height bought
  // nothing. 58 is the largest that still fits two rows of five inside the basket
  // (59px measured), so a big pile now reads noticeably bigger than before.
  emojiSizeMax: 58,
  emojiSizeMin: 26,
  // NOTE: the deliberate break from the answer cards' 3-wide piles is
  // `maxColsPerRow: 5` above, not a separate flag. Five per row means Teddy's
  // pile wraps at a different width than any card, so a child cannot answer by
  // matching the PATTERN instead of counting.
  // The label's own drop shadow, so it lifts off the sky.
  shadowDrop: 5,
  shadowAlpha: 0.18,
};

// ---------------------------------------------------------------------------
// BASKET ART — the ONE image every basket uses.
//
// The answer cards and Teddy's reference basket both draw this, at the universal
// size. Previously the basket was a Graphics drawing (rounded rect, lime
// gradient, two weave line sets, a rim band and a border); all of that is gone,
// replaced by the artwork.
//
// The image is a COVER fit into the basket's W x H box: `scale = max(W/artW,
// H/artH)`. That fills the box and crops the overflow rather than letterboxing,
// so a differently-shaped replacement image still fills the basket without
// squashing.
// ---------------------------------------------------------------------------
export const BASKET_ART = {
  // Must match the IMAGES key in assets.js.
  imageKey: 'basket',

  // HOW MUCH BIGGER THAN ITS BOX THE ART IS DRAWN.
  //
  // 1 = the art fills the card exactly; 1.06 = it overflows the card by 3% on
  // every side. The card box is unchanged, so the basket reads slightly bigger
  // and its wicker rim puffs out past the card edge, so it looks like it is
  // sitting IN the frame instead of printed on it.
  //
  // 1.06 IS A HARD CEILING, not a taste value. Two cards are only CARDS.gapPx
  // (22px) apart, so each art may grow at most 11px per side before neighbouring
  // baskets touch — and (scale - 1) * cardW / 2 <= 11 caps this at
  // 1 + 22/321 = 1.0685. At 1.12 the two baskets merged into one blob.
  //
  // The art is 321x190, the SAME aspect as the 321x190 card, so a uniform scale
  // is all that is needed: no cropping, no distortion.
  //
  // WHY THE INTERIOR IS COMPENSATED AUTOMATICALLY (below): the drawn art is
  // bigger but the card is not, so a fixed fraction-of-card inset would cover
  // MORE of the art as this grows — the visible rim would creep inward and eat
  // the pile. The interior is therefore derived from measurements taken on the
  // ARTWORK itself, which stay true at any scale.
  artScale: 1.06,

  // THE ARTWORK'S OWN INTERIOR, as fractions of THE IMAGE (not of the card).
  // Measured off the 321x190 file: the woven rim ends ~9% in from each side,
  // ~16% down from the top and ~11% up from the bottom. These express the art,
  // so they do not move when artScale does.
  artInnerXFrac: 0.09,
  artInnerTopFrac: 0.16,
  artInnerBottomFrac: 0.11,

  // A soft dark halo behind the art, so the basket separates from the pale sky —
  // the artwork has a transparent surround, so without this its outer edge fades
  // into the background.
  // A faint rounded band, not a blurred shadow: Phaser's Graphics has no blur, and
  // a CSS-style glow would mean an extra texture for very little gain.
  shadowColor: 0x0b4a6e,
  shadowAlpha: 0.16,
  shadowDropPx: 6,
};

// ---------------------------------------------------------------------------
// ITEM TILES — the little rounded card behind EVERY picnic item.
//
// WHY. The items used to be bare glyphs floating on a lime basket. The basket is
// real wicker artwork now, and its interior is a busy ORANGE weave: an orange, a
// cookie, a slice of bread, a tangerine and a sandwich all sat on a near-identical
// orange and effectively disappeared. A child could not count what she could not
// separate.
//
// So each glyph sits on its own opaque "sticker". It does two jobs at once: it
// guarantees contrast against any backdrop art, and it gives every item the same
// silhouette, so a pile reads as N discrete things rather than as a smear.
//
// The tile is sized FROM THE GLYPH, not from the cell, so it can never be larger
// than the space the glyph was allotted — that is what makes it safe to add
// without re-solving the layout.
// ---------------------------------------------------------------------------
export const ITEM_TILE = {
  // Tile width as a fraction of the glyph size.
  //
  // An emoji's INK is only about 0.6 of its font size (a Text box reserves the
  // font's full ascent/descent, most of which an emoji picture does not use), so
  // at 1.0 the sticker was much wider than the visible cookie and read mostly as
  // empty white. 0.92 fits the ink tightly while still leaving a margin.
  //
  // 0.92 x emojiFillRatio 0.88 = 0.81 of a cell, which keeps the neighbour gap.
  sizeFrac: 0.92,
  // Half of `sizeFrac` — the tile is centred on the glyph.
  radiusFrac: 0.26,
  // Opaque white, not translucent: a semi-transparent tile over orange weave just
  // produces a paler orange, which fixes nothing.
  fillColor: 0xffffff,
  fillAlpha: 0.94,
  // A hairline in the basket's own warm brown, so the sticker reads as part of
  // the artwork rather than as a hole punched in it.
  strokeColor: 0xe0a253,
  strokeWidth: 1.5,
  strokeAlpha: 0.55,
  // A short soft drop shadow, so a pile of tiles has depth instead of looking
  // printed flat onto the basket.
  shadowColor: 0x7a4408,
  shadowAlpha: 0.18,
  shadowDropPx: 2,
  // Behind the glyph, above the basket art.
  layer: 1,
};

// ---------------------------------------------------------------------------
// BASKET CARDS — the tappable answer area.
//
// THE WHOLE CARD IS THE TAP TARGET, not just the emoji inside it. Two cards for
// a two-basket round span most of the screen width, and three cards are still
// ~200px wide each, so a four-year-old cannot miss.
// ---------------------------------------------------------------------------
export const CARDS = {
  depth: 14,

  // ---- ONE CARD SIZE FOR EVERY ROUND ---------------------------------------
  //
  // A basket is the SAME SIZE whether the round offers two of them or three.
  // Only the POSITIONS change. That is deliberate: a child who has just learned
  // how big a basket looks should not have it resize under them between rounds,
  // and two different card sizes made the 3-basket round feel like a different
  // game.
  //
  // The size is driven by the TIGHTEST case: three baskets, laid out as two on
  // top and one centred below, on a "same" round (whose header is taller, so its
  // band starts lower).
  //
  //   available width  = 720 - 2*sideMargin    = 664
  //   cardW            = (664 - gapPx) / 2     = 321
  //   "same" band      = stackedHeaderBandTop..bandBottom = 562..940 = 378 tall
  //   two rows must fit 2*cardH + gapPx <= 378  ->  cardH <= 178
  //   cardH            = 176   ->  2*176 + 22 = 374, leaving 4px of slack
  //
  // 321x200 is still a comfortable landscape basket. The height is set by the
  // TWO-ROW case on a "same" round, because that round has the tallest header
  // (Teddy + his two-row basket + the question).
  cardW: 321,
  cardH: 190,

  // Vertical band the cards occupy on a normal round. `bandBottom` is shared, and
  // sits just above the hint button's row (the hint's top edge is 978).
  //
  // The first four rounds read as too airy — a large empty strip between the prompt
  // and the cards, and another below them. The cards are vertically CENTRED in this
  // band, so the gap above and below is `(bandHeight - cardH) / 2`; raising bandTop
  // while keeping bandBottom is what closes the top gap.
  //
  // 300..940 leaves 18px above the cards and 38px below — previously 56px above.
  bandTop: 300,
  bandBottom: 940,
  // On a "same" round the header stacks (bear + basket on one row, question
  // below), so the cards start lower on those rounds. It is the ONLY difference
  // between the two round types, and it is deliberate: on that round there is
  // genuinely more content above.
  //
  // 536: the bubble moved down to clear the basket's upward tail, so the cards
  // follow it. Its bottom edge is 369 + 166 = 535. This band also ends at the
  // shared `bandBottom`.
  stackedHeaderBandTop: 536,
  // Gutter between cards, and the outer margin from the canvas edge.
  gapPx: 22,
  sideMargin: 28,

  // No flat border any more — the artwork supplies its own outline, so a
  // `borderColor` would be dead tuning that appears to affect nothing.
  // `borderWidth` survives only as the stroke width of the correct/wrong RING.
  radius: 28,
  borderWidth: 4,
  shadowDrop: 9,
  shadowAlpha: 0.20,
  // THE BASKET IS AN IMAGE NOW. The lime gradient (`fillColor`/`fillTop`/
  // `fillBottom`), the two weave line sets (`weave*`) and the painted rim band
  // (`rimHeight`/`rimColor`/`rimAlpha`/`rimLine*`) all used to live here and were
  // drawn with Graphics. They are gone, replaced by BASKET_ART below — keeping
  // them would be dead tuning that lies about affecting the basket.

  emojiMin: 30,
  // A ceiling only a SMALL pile reaches, because the actual size is derived per
  // ROUND from the densest basket — see roundEmojiSize() in levels.js. That is
  // what stops a 2-item basket drawing giant glyphs next to a 5-item basket
  // drawing small ones, which taught "bigger picture = more".
  emojiMax: 88,
  // How much of the cell a glyph may occupy. 0.88 leaves a visible gap between
  // neighbours while still reading as a full pile.
  emojiFillRatio: 0.88,
  // ---- THE EMOJI CLIPPING FIX ---------------------------------------------
  //
  // Phaser sizes a Text object from its font metrics, and an EMOJI's glyph
  // overflows that box at the TOP: rendered at the font's nominal size, the top
  // of the picture is cut off. `BasePreloadScene` already compensates for its
  // bouncing emoji with `setPadding({ top: 24, bottom: 8 })`, and this is the
  // same fix.
  //
  // `padTopPct` is a PERCENTAGE of the glyph size rather than pixels, because
  // the glyph size varies per round (it is derived from the densest basket).
  // 18% is enough for the tallest common emoji; 4% at the bottom covers the
  // descender room an emoji does not really use but a Text box still reserves.
  padTopPct: 18,
  padBottomPct: 4,

  // Numerals replace the emoji grid in the second half. Each numeral is scaled
  // down to fit its card at runtime, so numeralMax is a CEILING, not a size.
  numeralMax: 128,
  numeralColor: '#334155',
  // The white plate behind a numeral, as a multiple of the numeral's own width.
  //
  // The numeral was the ONE piece of content left sitting bare on the basket's
  // orange weave; dark slate on mid-orange is a marginal pairing at the exact size
  // a child must read across a desk, and it made the numeral cards look like a
  // different component from the item cards. Reuses the already-baked ITEM_TILE
  // texture, so it adds no texture at all — just one Image per numeral card.
  numeralPlateScale: 1.45,
  numeralBreatheScale: 1.05,
  numeralBreatheMs: 2600,

  // ---- THE OBJECT REVEAL (numeral rounds only) ------------------------------
  //
  // "Show as objects" turns a bare numeral into a countable pile. It used to draw
  // 18px glyphs INSIDE the card, on top of the numeral — unreadable at arm's
  // length and it covered the very number it was explaining.
  //
  // It now draws a row BELOW each card, at a real size. The cards are centred in
  // their band, so there is room under them without moving anything.
  objectHintEmojiSize: '34px',
  // Distance from the card's BOTTOM edge to the CENTRE of the revealed row.
  //
  // It must exceed the row's own half-height, or the plate slides back over the
  // card. A two-row reveal (10 items) is 2*38 + 2*8 = 92 tall, so its half-height
  // is 46 — at the old 26 the plate overlapped the card by 20px.
  //
  // 54 clears the LOWEST card (the centred third basket on a 3-basket round) and
  // still leaves the plate above the hint button: plate bottom 921 vs hint top 978.
  objectHintGapPx: 54,
  // Glyph spacing in the row, and how many fit before it wraps.
  objectHintSpacingPx: 38,
  objectHintPerRow: 5,
  // A soft white plate behind the row, so the glyphs read over the basket weave
  // of the card above and the sky below.
  objectHintPlateColor: 0xffffff,
  objectHintPlateAlpha: 0.9,
  objectHintPlateRadius: 14,
  objectHintPlatePadX: 12,
  objectHintPlatePadY: 8,

  // States. A correct card is marked by its green RING (drawn outside the body);
  // its own border is left alone, so there is no separate correct border colour.
  wrongShakePx: 8,
  wrongShakeMs: 320,
  wrongBorderColor: 0xef4444,
  correctRingColor: 0x86efac,
  correctRingWidth: 6,
  dimAlpha: 0.4,

  // ---- HINT HIGHLIGHT: ANIMATED BUT SUBTLE ---------------------------------
  //
  // A static yellow ring was easy to miss next to a card that already has a lime
  // fill and a weave. The hint now draws TWO rings that breathe out of phase, so
  // the card reads as "alive" without flashing or moving anything the child might
  // try to tap.
  //
  // It is deliberately a PULSE, not a bounce: no scale change, no position
  // change, nothing that could be mistaken for the card itself reacting to a tap.
  hintRingColor: 0xfde047,
  hintRingWidth: 5,
  // A second, fainter ring just outside the first.
  hintRing2Color: 0xfef08a,
  hintRing2Width: 3,
  hintRing2Offset: 7,
  // The breath. Both rings fade between these alphas, out of phase with each
  // other so the pair never blinks in unison (which reads as a fault light).
  hintAlphaMin: 0.35,
  hintAlphaMax: 1,
  hintPulseMs: 900,
  hintPulse2Ms: 1350,
  // A soft halo behind the whole card, tinted and faded on the same breath.
  hintGlowColor: 0xfde047,
  hintGlowAlphaMin: 0.05,
  hintGlowAlphaMax: 0.16,
  hintGlowSpreadPx: 16,
  // How long the red border and shake hold before the card resets.
  wrongHoldMs: 640,
  // How long the green card sits before the run advances.
  correctHoldMs: 950,
};

// ---------------------------------------------------------------------------
// HINT — one free nudge per round, by request.
//
// It never reveals the answer itself: on an object round it rings the correct
// card, and on a numeral round it reveals the amount as objects. Both are
// scaffolds, not answers, which is what keeps the game teachable.
// ---------------------------------------------------------------------------
export const HINT = {
  // A DOCKED BUTTON at the bottom of the canvas, not a pill floating wherever the
  // cards happen to end. Its own row is reserved (the cards never reach it), so
  // it is a stable, always-in-the-same-place target.
  //
  // Pushed down to 1004 to buy back the height the two-row 3-basket layout needs.
  // 1004 + half a 52px pill = 1030, which still leaves 50px of margin above the
  // canvas edge, so it does not read as clipped.
  y: 1004,
  fontSize: '26px',
  paddingX: 30,
  paddingY: 15,
  textColor: '#0c4a6e',
  bgColor: 0xffffff,
  bgAlpha: 0.96,
  depth: 18,
  // Dimmed once used, so "you already spent it" is visible without removing it
  // (removing it would shift the layout and look like a bug).
  usedAlpha: 0.55,
  objectLabel: '\uD83D\uDD0D Need a hint?',
  objectLabelShown: '\uD83D\uDD0D Hint shown!',
  numeralLabel: '\uD83D\uDD22 Show as objects',
  numeralLabelShown: '\uD83D\uDD22 Counting shown!',
};

// ---------------------------------------------------------------------------
// SUCCESS CARD — the panel shown between rounds.
//
// It is DISMISSED BY A TAP, matching the React original, because the card is
// where the result sentence is read and a child should get as long as they want
// with it.
// ---------------------------------------------------------------------------
export const COMPLETE = {
  depth: 35,
  panelY: 540,
  panelW: 600,
  panelH: 620,
  panelRadius: 52,
  panelColor: 0xffffff,
  panelAlpha: 0.95,
  popMs: 380,
  popFromScale: 0.7,
  popEase: 'Back.easeOut',

  emojiY: -214,
  emojiSize: '92px',
  emoji: '\uD83E\uDDFA\uD83C\uDFC6',

  titleY: -110,
  titleSize: '42px',
  titleColor: '#1e293b',
  title: 'Picnic packed perfectly!',

  subtitleY: -42,
  subtitleSize: '26px',
  subtitleColor: '#64748b',
  subtitleTemplate: (stars, total) => `You earned ${stars} out of ${total} stars`,

  meterY: 8,
  meterW: 290,
  meterH: 18,
  meterRadius: 9,
  meterTrackColor: 0xe2e8f0,
  meterFillColor: 0xfbbf24,
  meterTextColor: '#334155',
  meterTextSize: '22px',

  // The wrong-count note, so the run reports its own accuracy the way the other
  // games do ("Perfect run!" / "3 wrong tries").
  noteY: 62,
  noteSize: '22px',
  noteColor: '#94a3b8',
  notePerfect: 'Perfect run!',
  noteTemplate: (n) => `${n} ${n === 1 ? 'wrong try' : 'wrong tries'}`,

  buttonGapY: 152,
  buttonFontSize: '30px',
  buttonPaddingX: 28,
  buttonPaddingY: 17,
  buttonText: '#ffffff',
  replayLabel: '\uD83D\uDD01 Play again',
  replayTop: 0xf472b6,
  replayBottom: 0xec4899,
  homeLabel: '\uD83C\uDFE0 Back home',
  homeTop: 0x38bdf8,
  homeBottom: 0x0284c7,
  buttonShadowDrop: 7,
  buttonShadowAlpha: 0.16,
  buttonOffsetX: 146,
};

// ---------------------------------------------------------------------------
// SFX — all clips are pre-recorded (see assets.js). TTS is never used in these
// Phaser games, so every spoken line is a clip.
// ---------------------------------------------------------------------------
export const VOICE = {
  prompt: 0.95,
  result: 0.95,
  wrong: 0.9,
  complete: 1,
};

// ---------------------------------------------------------------------------
// START SCREEN — the illustrated "how to play" card, shown once per visit.
//
// IT IS A SCENE, not a DOM overlay, for the same reason count-and-win's is: the
// art, the button and the narration all live on the shared 720x1080 canvas, so
// there is no second layout to keep in sync and the handover into round 1 is a
// scene swap rather than a re-mount.
//
// The music bed starts HERE (see StartScene.create), not on the Play tap.
// ---------------------------------------------------------------------------
export const START = {
  depth: 10,
  guideImageKey: 'guide',
  playImageKey: 'playButton',

  // A brief fade so the handover from the loader is not a hard cut.
  fadeInMs: 320,
  // The fallback backdrop if the guide art fails to load. Sampled from the
  // artwork's own sky, so the screen still looks deliberate rather than broken.
  fadeColor: 0x28bffe,

  // The button's HEIGHT is tuned; its width follows the art's 2.75 aspect, so it
  // is never squashed. 104 tall = 286 wide — big enough for a four-year-old to
  // hit confidently.
  playHeight: 104,
  // Distance from the BOTTOM edge. The guide's own lower area is open grass, so
  // the button sits in that space rather than over the numbered instructions.
  playBottomInset: 40,

  // THE ANIMATION, in two layers so it reads as alive rather than as a GIF:
  //
  //   1. a slow vertical BOB (position), so the eye is drawn to it;
  //   2. a softer BREATHE (scale), on a different period, so the two never settle
  //      into a single obvious pulse.
  //
  // Both are anchored on `baseScale`, because a scale tween that targets an
  // absolute 1 would wipe out the aspect-derived scale the image needs.
  bobPx: 8,
  bobMs: 900,
  breatheScale: 1.045,
  breatheMs: 1250,
  // A warm glow behind the pill, pulsing on its own slower period. Drawn as a
  // rounded rect rather than a blurred halo because Graphics cannot blur.
  glowColor: 0xffe066,
  glowAlphaMin: 0.12,
  glowAlphaMax: 0.3,
  glowPadPx: 14,
  glowMs: 1100,

  // Press feedback: the button dips and dims slightly, then the scene advances.
  pressScale: 0.94,
  pressMs: 90,
  // The scene waits this long after the press before starting the game, so the
  // press animation is actually SEEN rather than replaced instantly.
  handoverMs: 140,

  // The start-screen narration. A one-shot, not the bed.
  introVolume: 0.95,
  // Browsers block audio before a user gesture; the child reached this screen by
  // tapping a game card, so playback usually works. When it does not, the first
  // pointerdown retries instead of showing an error a child cannot act on.
  retryIntroOnTouch: true,
};

export const SFX = {
  tapKey: 'pop1',
  tapVolume: 0.6,
  correctKey: 'pop2',
  correctVolume: 0.7,
  wrongKey: 'wrong',
  wrongVolume: 0.55,
  bgMusicVolume: 0.24,
};

// ---------------------------------------------------------------------------
// CONFETTI — one burst per correct answer, one larger at the end.
// ---------------------------------------------------------------------------
export const CONFETTI = {
  depth: 45,
  countCorrect: 22,
  countComplete: 60,
  colors: [0xff6fa5, 0xffd93d, 0x6bcb77, 0x4fc3f7, 0x9b5de5, 0xff9f45],
  sizeMin: 6,
  sizeMax: 12,
  fallMinMs: 1200,
  fallMaxMs: 2400,
  driftMaxPx: 110,
  spinMaxDeg: 540,
  // Spawned ABOVE the canvas so every piece falls in from the top edge rather
  // than materialising part-way down the screen.
  spawnYAboveMul: -0.08,
  spawnYSpreadPx: 90,
  spawnXMinFrac: 0.08,
  spawnXMaxFrac: 0.92,
};

// One aggregate, so a future live-tuning panel can read the whole config.
export const TUNING = {
  START,
  BACKGROUND_ART,
  HUD,
  TEDDY,
  REFERENCE,
  BASKET_ART,
  ITEM_TILE,
  CARDS,
  HINT,
  COMPLETE,
  VOICE,
  SFX,
  CONFETTI,
};
