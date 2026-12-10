// tuning.js
// Making & Splitting Groups (Captain Nova's Cargo Split) — THE TUNING FILE.
//
// Every adjustable number the scene reads lives here, so the whole game can be
// re-laid-out and re-timed by eye without touching GameScene.js. Nothing in
// this file is stateful and it imports nothing, so saving it is always safe.
//
// Coordinates are INTERNAL pixels on the shared 720x1080 portrait canvas (see
// DEFAULT_BASE_RESOLUTION in @/phaser/config). x = 0 is the left edge, y = 0 the
// top, (360, 540) is the centre.
//
// THE VERTICAL BUDGET (checked arithmetically, top to bottom — each block's
// extent is written out so a change here can be re-verified without running):
//
//   HUD readout      y 42   (26px → 25..59)
//   phase dots       y 72   (r 4  → 68..76)
//   title            y 106  (30px → 86..126)
//   mission card     152..294 on a two-line ('half') round, 152..268 on one line
//   balance scale    304..359   ← HALF ROUNDS ONLY, sits under the card
//   cargo bay        366..538   (label inside at 386, count 416, pieces 447..501)
//   rockets          570..806   (label 545..571, count 615..661, pieces 663..771)
//   fins             806..828
//   flames           814..850
//   number helper    861..931   ← TARGET ROUNDS ONLY
//   feedback toast   937..979
//   check button     992..1051

// ---------------------------------------------------------------------------
// BACKDROP — the React version's 3-stop space gradient, painted as two stacked
// gradient rects because Phaser's fillGradientStyle blends only one colour pair.
// ---------------------------------------------------------------------------
export const BACKGROUND_COLOR = '#0B1130';

export const SKY = {
  top: 0x0b1130,
  mid: 0x1b1f52,
  bottom: 0x3a2a6b,
  // Where top→mid hands over to mid→bottom, as a fraction of height. Matches
  // the loading scene's midStop so the handover has no visible seam.
  midStop: 0.5,
};

// Static twinkling stars. A fixed count, not a random amount: this paints on the
// very first frame after a cold Render start, so it has to stay cheap.
export const STARS = {
  // MORE STARS (26 -> 44). These are now the dominant background motion, so the
  // field needs to read as continuous rather than as scattered dots. 44 circles is
  // still a trivial draw cost — they are single tinted quads, not textures.
  count: 44,
  depth: -30,
  sizeMin: 4,
  sizeMax: 10,
  // Twinkle runs on its own period per star, so the field never pulses as one.
  pulseMsMin: 1800,
  pulseMsMax: 3600,
  alphaMin: 0.22,
  alphaMax: 0.95,
  color: 0xffffff,
  // FALL SPEED, IN PIXELS PER SECOND — not a duration.
  //
  // The field is a continuously scrolling surface (see buildStars / update), so the
  // unit is speed rather than "time to cross the screen": a star wraps from the
  // bottom edge to the top and keeps going, so there is no crossing to time.
  //
  // BIGGER = FASTER. Size is the only depth cue a flat dot has, so the speed is
  // interpolated from `speedMin` at the smallest star to `speedMax` at the largest.
  //
  // The canvas is 1080 tall, so 30 px/s crosses in ~36s and 48 px/s in ~22s. The
  // spread is deliberately modest: a wider one reads as stars on separate
  // conveyors rather than as one surface.
  speedMin: 30,
  speedMax: 48,
};

// The three drifting space props from the React version. Decorative only, and
// kept in the OUTER bands so they never sit behind play pieces. These bob in
// place (a ±drift on two axes); the rock that CROSSES the screen is ASTEROID.
export const DRIFTERS = {
  depth: -20,
  fontSize: '52px',
  // A slow sideways wobble layered on top of the descent, so a body does not fall
  // in a dead-straight line.
  driftPx: 10,
  list: [
    { emoji: '🪐', xFrac: 0.86, alpha: 0.9, size: '64px' },
    { emoji: '🌙', xFrac: 0.1, alpha: 0.8, size: '44px' },
    { emoji: '☄️', xFrac: 0.78, alpha: 0.7, size: '40px' },
  ],
  // FALL, NOT BOB. These used to hover in place; they now travel from above the
  // top edge to below the bottom edge and repeat, which — with the play field
  // static — reads as the ROCKETS moving forward and the scenery streaming past.
  // Each body gets its own duration so they never form a visible rank.
  fallMinMs: 14000,
  fallMaxMs: 26000,
  // Staggered negative delays so the sky is populated on the first frame instead
  // of emptying for the whole of the first fall.
  staggerMs: 6000,
  // Spawned this far outside the canvas, so bodies enter and leave off-screen.
  offscreenPx: 90,
  swayPx: 14,
  swayMs: 5200,
};

// ---------------------------------------------------------------------------
// ASTEROID — a rock that actually TRAVELS, left to right and downhill, looping.
//
// The old version only bobbed in place (DRIFTERS), which reads as a static
// sticker. This one crosses the whole canvas on a diagonal, spins slowly as it
// goes, and restarts from off-screen left every lap.
//
// It is pinned to the OUTER edge of the sky (the band right of the cargo bay's
// right rail and above the rockets) by keeping `yStartFrac`/`yEndFrac` small, so
// it can never drift behind a play surface and cost a child a tap.
// ---------------------------------------------------------------------------
export const ASTEROID = {
  // FEWER ROCKS (5 -> 2). At 5 they crowded the play area and pulled attention
  // away from the rockets; 2 reads as occasional debris passing the ship.
  count: 2,
  depth: -25,
  emoji: '🪨',
  fontSize: '46px',
  // THEY FALL, TOP TO BOTTOM, AT A RANDOM COLUMN EACH LAP.
  //
  // This used to be a left-to-right diagonal. A downward stream is what makes the
  // STATIONARY play field read as travelling forward — the scenery rushes past
  // and the rockets, prompt and cargo appear to hold position and move forward.
  //
  // Randomness is applied per-lap, not once at creation: the tween's onRepeat
  // re-rolls the column, so successive falls do not retrace the same line.
  xMinFrac: 0.04,
  xMaxFrac: 0.96,
  // Starts above the top edge and finishes below the bottom, so each rock enters
  // and leaves off-screen rather than appearing or vanishing in view.
  yStartFrac: -0.12,
  yEndFrac: 1.12,
  alpha: 0.55,
  // Bigger rocks fall nearer the camera and fall FASTER; a small size multiplier
  // spread is what gives the field depth instead of looking like a flat layer.
  sizeMin: 0.6,
  sizeMax: 1.25,
  durationMinMs: 7000,
  durationMaxMs: 16000,
  // With only 2 rocks, the stagger has to be a large fraction of a fall or both
  // enter at once and then leave the sky empty. 6000 offsets them by roughly half
  // a fall.
  staggerMs: 6000,
  // A slow tumble across the fall.
  spinDeg: 200,
  // A sideways lean, so a rock does not fall in a dead-vertical line.
  driftMaxPx: 40,
};

// ---------------------------------------------------------------------------
// HUD — the round readout and mute.
//
// THERE IS NO HOME BUTTON AND NO STAR METER. Home lives outside the canvas in
// GamePage.jsx, so a second one here is a duplicate that also eats the left of
// the row. Stars are still tallied for the end card and the play-session log.
// ---------------------------------------------------------------------------
export const HUD = {
  depth: 60,
  y: 42,
  muteX: 664,
  readoutX: 360,
  roundSize: '26px',
  roundColor: '#ffffff',
  roundTemplate: (current, total) => `Mission ${current} of ${total}`,
  // The 10 progress dots, under the readout. The phase boundaries (before round
  // 4 and before round 6) get a short divider, like the React original's markers.
  dotsYOffset: 30,
  dotRadius: 4,
  dotGapPx: 18,
  dividerMarkers: [3, 5],
  dividerW: 2,
  dividerH: 14,
  dividerColor: 0xffffff,
  dividerAlpha: 0.4,
  dotDoneColor: 0xffffff,
  dotUpcomingColor: 0xffffff,
  dotUpcomingAlpha: 0.3,
  dotCurrentColor: 0xfde047,
  dotPulseScale: 1.6,
  dotPulseMs: 900,
};

// ---------------------------------------------------------------------------
// TITLE + NOVA — the mission header.
//
// The React version spoke every prompt with the browser's speechSynthesis. That
// is gone (TTS is never used in these Phaser games), so the mission prompt is
// now READ off the card instead of heard. THE WORDING IS UNCHANGED.
// ---------------------------------------------------------------------------
// THE TITLE IS GONE. "Captain Nova's Cargo Split" restated the game the child
// had just tapped and ate a whole row above the mission card; the round readout
// and the card already say everything that matters. Removing it frees 34px of
// vertical budget, which the rockets below now use.

export const NOVA = {
  depth: 45,
  // WHILE THE PROMPT IS SPEAKING the octopus is lit by a soft pulsing halo, so a
  // silent room still points at who is talking. Two stacked discs rather than one:
  // the wider, fainter ring is what gives the glow a soft edge instead of a hard
  // circle.
  glow: {
    depth: 44,
    radius: 92,
    outerScale: 1.35,
    color: 0xfde68a,
    innerAlpha: 0.3,
    outerAlpha: 0.14,
    // The pulse rides on top of the fade-in, so the glow breathes while it is up.
    pulseScale: 1.12,
    pulseMs: 900,
    fadeInMs: 180,
    fadeOutMs: 260,
  },
  // THE OCTOPUS SPRITE, replacing the spaceman emoji. A 400x400 RGBA PNG drawn as
  // a Phaser Image — so there is no ascent to clip and no padding to add.
  imageKey: 'octopus',
  // Display height in internal px; the width follows the art's aspect.
  //
  // 150 — up from 104, to fill the spare column between the canvas edge and the
  // card (`CARD.left` 168). At x=84 a 150px square spans 9..159, so it occupies
  // the whole free column with 9px of canvas margin and 9px of air before the
  // card.
  imageHeight: 150,
  emojiX: 84,
  // CENTRED AGAINST THE CARD, vertically.
  //
  // The card's height changes with its content, so this is the anchor it aims
  // for; `drawMissionCard` re-centres the sprite on the card's measured midpoint
  // every round (see NOVA.centreOnCard below), which is what actually keeps the
  // two aligned on a two-line prompt.
  emojiY: 214,
  // When true, the sprite's y is set to the card's vertical midpoint each round
  // rather than to `emojiY`. This is the "centre it against the prompt" behaviour.
  centreOnCard: true,
  // Idle: a slow rock AND a bob, each on its own period, so the loop never
  // visibly repeats. Transform-only on ONE object (it is an emoji, so there is
  // nothing to cut or seam).
  rockDeg: 4,
  rockMs: 3000,
  bobPx: 5,
  bobMs: 4200,
  shakeDeg: 8,
  shakeMs: 360,
  // Streak badge, shown only from a streak of 2 (React: `streak >= 2`).
  //
  // IT SITS ON THE OCTOPUS NOW, not floating beside it. The offsets below are from
  // the sprite's CENTRE, so the badge tracks the character as it bobs rather than
  // staying at a fixed screen point — which is what made it look detached.
  //
  // `badgeOffsetX/Y` put it on the character's upper-right shoulder. They are
  // deliberately inside the 150px sprite's half-width, so the badge always overlaps
  // the art.
  streakFrom: 2,
  badgeOffsetX: 46,
  // Raised off the character (was -52) so the pill sits clear of the head instead
  // of across it.
  //
  // -66, NOT higher. At -76 the badge's top edge reached y≈82 on a one-line card,
  // which is level with the HUD's progress dots (y 72) and above the card's own top
  // edge — the pill floated in the header. -66 keeps a clear gap over the sprite
  // while staying inside the mission-card band.
  badgeOffsetY: -66,
  // BIGGER: 17 -> 26px. At 17 it was smaller than body text and easy to miss, which
  // defeats the point of a streak reward.
  streakBadgeSize: '26px',
  streakBadgeFill: '#f97316',
  // BLACK OUTLINE on the numeral. Drawn via the Text's own `stroke`, so it scales
  // with the font and needs no extra object.
  streakBadgeStroke: '#000000',
  streakBadgeStrokeWidth: 4,
  // The pill's padding around the text. The background is a Graphics
  // `fillRoundedRect` sized from the measured text, because Phaser's Text
  // `backgroundColor` is always a SQUARE-cornered rect.
  badgePadX: 10,
  badgePadY: 4,
};

// The white mission card beside Nova. Its `left`/`right`/`top` are the box
// rails; the card measures its own content and grows DOWNWARD, so a two-line
// instruction pushes the seam below it rather than overlapping anything.
export const CARD = {
  depth: 45,
  // LEFT RAIL moved right from 140 to 168, so the octopus (which spans 24..128)
  // has clear air to the card instead of touching it. The card is wider than it is
  // tall and its content is centred, so moving one rail and not the other just
  // re-centres the text inside a narrower box.
  left: 168,
  right: 664,
  // Pulled up from 152 into the space the deleted title used to occupy, so the
  // card sits under the HUD and everything below it gains room.
  top: 112,
  radius: 24,
  paddingX: 18,
  paddingY: 12,
  fill: 0xffffff,
  fillAlpha: 0.94,
  shadowDrop: 5,
  shadowAlpha: 0.18,
  // Line 1: the quantity (a spelled word on target rounds, as in the React
  // original) plus the cargo emoji.
  //
  // MUCH BIGGER: 36 -> 54. This is the one line a child reads at a glance to know
  // how much cargo there is, and at 36 it was the same size as the instruction
  // text below it.
  numeralSize: '54px',
  numeralColor: '#4f46e5',
  // Scaled up with the numeral so the two stay proportionate, and padded for the
  // same clipping reason as the pieces.
  emojiSize: '50px',
  emojiPadY: 10,
  emojiGap: 8,
  // Lines below: the instruction, wrapped inside the card.
  //
  // MUCH BIGGER: 18 -> 30. The instruction is the sentence the child has to act
  // on, so it should not be the smallest text on the screen.
  bodySize: '30px',
  bodyColor: '#475569',
  teamBright: { red: '#e11d48', blue: '#2563eb' },
  bodyLineGap: 4,
  bodyTopGap: 8,
};

// ---------------------------------------------------------------------------
// BALANCE SCALE — a literal seesaw that reports the WEIGHT IN REAL TIME.
//
// It is shown on EVERY round, not only the 'half' rounds: the weight of the two
// rockets is information the child uses in all three phases (in a target round
// it shows immediately that Red is heavier than Blue). The React version hid it
// outside 'half' mode, which made the same information available only once every
// five rounds.
//
// It updates from the same data every other readout uses (see refreshScale), it
// eases rather than snapping, and while a piece is being DRAGGED over a rocket it
// PREVIEWS the tilt that rocket would have — so the weight moves under the
// child's finger before they let go.
//
// The block's origin is the BEAM PIVOT. Everything is drawn relative to it.
// ---------------------------------------------------------------------------
export const SCALE = {
  depth: 46,
  // The beam pivot's y. With the title row gone the card now ends at ≈236 on a
  // two-line round, so 258 clears it; the caption below ends at ≈316, which
  // clears the bay (top 324). TITLE removal, CARD.top, this and BAY.top are one
  // chain — moving any of them means re-checking the rest.
  pivotY: 258,
  // The post runs DOWN from the pivot. There is deliberately nothing above the
  // beam: a decorative tip there sat at 276..286 and collided with the two-line
  // card, and it bought nothing a seesaw needs.
  mastH: 26,
  mastW: 6,
  mastColor: 0xc4b5fd,
  beamW: 132,
  beamH: 6,
  beamColor: 0x8b5cf6,
  // A pan on each end; the discs ARE the Red and Blue markers.
  panR: 11,
  panOffsetX: 60,
  panDropY: 11,
  redPanColor: 0xf87171,
  bluePanColor: 0x60a5fa,
  // Tilt: degrees per unit of difference, clamped so it never flips over.
  degPerUnit: 6,
  maxTiltDeg: 24,
  // The beam eases to its new angle rather than snapping, which is what makes it
  // read as a real scale settling. A LIVE PREVIEW uses a shorter ease so it
  // tracks the finger instead of lagging behind it.
  tiltMs: 400,
  tiltPreviewMs: 90,
  // 58 puts the caption below the LOWEST a tilted pan can reach (45.4 below the
  // pivot at maxTiltDeg) with a few px of air, so a big tilt can never draw a
  // pan over the words.
  captionY: 58,
  captionSize: '14px',
  captionBalanced: '⚖️ Balanced!',
  captionUnbalanced: 'Make them match!',
  captionBalancedColor: '#6ee7b7',
  captionUnbalancedColor: '#ffffff',
  captionUnbalancedAlpha: 0.72,
};

// ---------------------------------------------------------------------------
// CARGO BAY — the loose pile. Every piece starts here, and the bay is the
// biggest thing on screen because it is where the child's attention starts.
// ---------------------------------------------------------------------------
export const BAY = {
  depth: 20,
  left: 20,
  right: 700,
  // Moved up from 366 to sit under the scale and above the taller rockets.
  top: 324,
  // SHORTENED 156 -> 128 so the rocket zone below can be a full 332 tall (the
  // art's own height) without pushing the fire into the number row. This is the
  // height the brief allowed: "you can stretch the height down slightly".
  //
  // Everything inside still fits: label 346, count 380 (360..400), pieces
  // 389..443, all inside 324..452.
  height: 128,
  radius: 28,
  fill: 0xffffff,
  fillAlpha: 0.1,
  borderW: 4,
  borderColor: 0xa5b4fc,
  borderAlpha: 0.5,
  // The dashed edge that says "this is a place you can drop things". Phaser has
  // no dashed stroke, so it is drawn as short segments plus solid corners.
  dashLen: 14,
  dashGapPx: 10,
  // The label chip sits INSIDE the panel's top-left, so it costs no interior
  // space and cannot collide with the balance scale above.
  labelText: '🛰️ Cargo Bay',
  labelSize: '17px',
  labelFill: 0xffffff,
  labelFillAlpha: 0.94,
  labelTextColor: '#475569',
  labelPadX: 12,
  labelPadY: 5,
  labelX: 90,
  labelY: 346,
  // The bay's own count, in the TOP-RIGHT CORNER of the panel.
  //
  // `countRightInset` measures in from the panel's right rail and `countY` is its
  // vertical centre, so it sits on the same line as the "Cargo Bay" label chip on
  // the opposite side — a header row rather than a count floating in the middle.
  countRightInset: 22,
  countY: 346,
  // BIGGER: 38 -> 52. At 38 it read as a caption next to the cargo rather than as
  // the count of it, and the rocket counts are 46.
  countSize: '52px',
  countColor: '#e0e7ff',
  emptyText: 'All loaded!',
  emptySize: '17px',
  emptyColor: '#ffffff',
  emptyAlpha: 0.7,
  emptyY: 388,
  // THE PANEL'S TRUE VERTICAL CENTRE.
  //
  // The panel runs 324..452, so its midpoint is 388 — the pile was sitting at 412,
  // 24px low, which is why the cargo looked bottom-heavy. The header row (label
  // chip and count, both at y 346) is at the far left and far right, so a 70px
  // piece centred at 388 spans 353..423 and clears both horizontally.
  pileY: 388,
  // SAME SIZE AS A ROCKET'S CARGO (54 -> 70).
  //
  // The glyph is drawn at `PIECE.emojiSize` and then the whole piece is scaled by
  // `size / PIECE.designSize`, so a 54px square rendered the emoji at 54px while a
  // rocket's 70px square rendered the SAME emoji at 70px. Matching the square size
  // is what makes the bay's cargo read as the same objects, at the same size.
  pieceSize: 70,
  pieceGapX: 10,
  pieceGapY: 8,
  // Five at 70px + four 10px gaps = 390 inside a 680-wide panel, so a full round
  // still fits one row.
  piecesPerRow: 5,
  // The glow pulse when Check is tapped with cargo still loose.
  pulseMs: 900,
};

// ---------------------------------------------------------------------------
// ROCKETS — Red and Blue. Each is a WHOLE-ZONE drop target, sized far larger
// than the art so a child aiming at the rocket shape cannot miss.
// ---------------------------------------------------------------------------
export const ROCKETS = {
  depth: 22,
  // THE ZONE BOX MUST BE AS TALL AS THE ART DRAWS, and that is the actual fix.
  //
  // The art is SQUARE, so drawn 332 wide it is also 332 tall. While this box was
  // 276, the art overhung it by 56px ABOVE `top` — and because the art is
  // bottom-anchored, that overhang always landed in the cargo bay no matter what
  // value `top` was given. I tried 494, 500 and 518: every one put the rocket
  // 11-35px INSIDE the bay. (My earlier "clearance" readings were the sign
  // flipped: a positive number there meant BELOW the bay's bottom edge, i.e.
  // inside it. The screenshot was right and the arithmetic was wrong.)
  //
  // Setting the height to 332 makes the box and the art the same size, so the
  // overhang is exactly ZERO and `top` is simply where the rocket starts.
  //
  // 452 = the cargo bay's new bottom edge. The bay was shortened 156 -> 128 to pay
  // for the taller box; its own content (label 346, count 380, pieces 389..443)
  // still fits inside 324..452.
  top: 452,
  height: 332,
  // Two equal columns with a gap, inset from the canvas edges.
  gap: 16,
  leftInset: 20,
  rightInset: 20,

  // ---- THE ROCKET ART ---------------------------------------------------------
  //
  // A 400x400 RGBA PNG per colour. EVERY NUMBER BELOW WAS MEASURED FROM THE
  // PIXELS, not eyeballed — the probe decoded both files and reported identical
  // geometry, so one table serves both colours.
  //
  // ONE OBJECT. `cabin` lives INSIDE `image` because both describe the same
  // sprite and every reader wants them together; a sibling `cabin` key is what
  // made `art.cabin` undefined and froze the game on the loading screen.
  image: {
    keys: { red: 'rocketRed', blue: 'rocketBlue' },
    // The art's own pixel size, and where the opaque body actually starts/ends.
    artWidth: 400,
    artHeight: 400,
    opaqueTopPx: 8,
    opaqueHeightPx: 384,

    // THE ART IS NOT CROPPED. The whole rocket — fins, wings and all — is drawn at
    // full zone width.
    //
    // A previous version clipped the art to its middle band to make it look
    // smaller, which cut the fins off. That was a misreading of the request: what
    // needed to shrink is the BOX THE CARGO SITS IN, not the rocket.
    //
    // Square art drawn 332 wide is 332 tall, which is exactly the zone height
    // below, so there is no overhang.
    widthFrac: 1,

    // VERTICAL: the art's bottom sits ON the zone's bottom edge plus this nudge.
    yOffset: 0,

    // THE WHITE CABIN inside the art, where the cargo belongs. Fractions of the
    // ART's box, measured as x 11..388, y 15..363. The cargo grid is centred on
    // this rather than on the body, because that is what reads as "inside the
    // rocket".
    cabin: {
      xFrac: 11 / 400,
      yFrac: 15 / 400,
      wFrac: (388 - 11 + 1) / 400,
      hFrac: (363 - 15 + 1) / 400,
    },

    // HOW MUCH THE CARGO BOX IS INSET INSIDE THE MEASURED CABIN.
    //
    // The white cabin fills most of the art, and letting the emoji use all of it
    // made them touch the rocket's frame. This shrinks the BOX the emoji sit in
    // while leaving the rocket art completely untouched.
    //
    // THE TWO AXES ARE INSET DIFFERENTLY, and that is deliberate. Horizontally the
    // box wants a real margin from the frame (14%). Vertically it needs most of the
    // cabin's height, because a 2-row cargo block PLUS the count has to fit inside
    // it — at a uniform 14% the box was only 209 tall and a 46px numeral could not
    // sit under two rows of 70px pieces without leaving the box.
    boxInsetXFrac: 0.14,
    // Raised from 0.04. The box was starting almost at the rocket's neck, which
    // read as the cargo area beginning too high, and it left the pieces pinned to
    // the very top of it.
    boxInsetYFrac: 0.08,
  },
  themes: {
    red: {
      top: 0xfda4af,
      bottom: 0xf43f5e,
      border: 0x9f1239,
      fin: 0xe11d48,
      ring: 0xfecdd3,
    },
    blue: {
      top: 0x7dd3fc,
      bottom: 0x0ea5e9,
      border: 0x075985,
      fin: 0x0284c7,
      ring: 0xbae6fd,
    },
  },
  // NO LABEL CHIP. The "🔴 Red Rocket" / "🔵 Blue Rocket" pills are removed: the
  // rockets are unmistakably red and blue, and the wording duplicates the mission
  // card. `labelSize`/`labelFill`/`labelPad*`/`labelYOffset` all go with them.
  //
  // NO PORTHOLE TUNING. The art has its own window, so the drawn white circle is
  // deleted.
  //
  // The count sits BELOW the cargo, measured DOWN from the cabin's top edge, so it
  // lands in the white space rather than on the art's frame.
  // 232 keeps the numeral INSIDE the inset cargo box (208px tall) while clearing
  // the 2-row cargo block, which ends at 30 + 176 = 206. Measuring against the
  // inset box rather than the full cabin is what the smaller box requires: at 254
  // the count fell below the box and onto the rocket's frame.
  // BIGGER: 34 -> 46. At 34 the numeral was smaller than a cargo piece and read as
  // a caption rather than as the count.
  //
  // 214 keeps it INSIDE the box, which the larger `boxInsetYFrac` shrank to 243px:
  // 214 + 23 = 237 of 243. It still clears the 2-row cargo block, which ends at
  // 187.
  countY: 214,
  countSize: '46px',
  // White on a WHITE cabin was invisible. This is a dark slate instead, which is
  // also what the outline below is drawn against.
  countColor: '#334155',
  // A THIN OUTLINE around the numeral, so it stays legible wherever it lands on
  // the art. Outline rather than a filled pill: a pill would be another shape
  // competing with the cabin, and the brief asked for thin.
  countStrokeColor: '#ffffff',
  countStrokeWidth: 4,
  // The goal badge (target rounds only), pinned top-right so it costs no space.
  goalSize: '18px',
  goalFill: 0xffffff,
  goalTextColor: '#334155',
  goalPadX: 9,
  goalPadY: 4,
  goalRightInset: 12,
  goalTopInset: 16,
  // Cargo inside a rocket, laid out inside the CABIN rather than the zone.
  //
  // THREE PER ROW, and anything beyond that wraps to a SECOND line. Five in a row
  // read as a strip; three plus a wrap reads as a little pile being loaded. A
  // rocket can hold at most 4, so the second line is at most 1 piece.
  // SIZED TO THE INSET CARGO BOX. With the art at full width the measured cabin is
  // ~314px, and `boxInsetFrac` 0.14 leaves 72% of that — ~226px. Three 70px pieces
  // need 3x70 + 2x4 = 218, which fits with a little margin.
  //
  // 78, up from 56. The box's top edge moved down (see boxInsetYFrac), and row 0
  // needs a comfortable margin below that edge rather than being pinned against
  // it: at 78 its top edge lands 43px into the box instead of 21px, which is what
  // "the top of the object area is too high" was reporting.
  pileTop: 78,
  pieceSize: 70,
  pieceGapX: 4,
  pieceGapY: 4,
  piecesPerRow: 3,
  // The height reserved for the cargo block. A 2-row pile (70 + 4 + 70 = 144) is
  // CENTRED in this band, so a 1-row and a 2-row round both sit around the same
  // line instead of the second line shoving the first upward.
  pileBlockH: 144,
  emptyText: 'Drop cargo here!',
  emptySize: '15px',
  emptyColor: '#ffffff',
  emptyAlpha: 0.82,
  // Shares the cargo row's y: the hint and the pieces are mutually exclusive,
  // so they can occupy the same space.
  emptyY: 132,
  // NO FIN TUNING. The art carries its own fins, so the two drawn triangles are
  // deleted — leaving them in would draw a second pair over the real ones.
  // THE FIRE — a 26-frame PNG sequence played inside the scene. (The SVG could
  // not be used here: Phaser rasterises an SVG once and never runs its SMIL
  // timeline, so it would render as a single frozen frame.)
  thruster: {
    // One animation key, shared by both rockets — the flame is identical and a
    // second key would be a duplicate.
    animKey: 'fire',
    // Drawn height in internal px. The source art is ~690px tall, so the scale is
    // roughly 0.08 — hence every tween multiplies the stored base scale.
    //
    // 50, reduced from 70. 70 was tuned against the earlier 0.83-scaled art and
    // is oversized at full width; 50 also buys the room needed to put the rocket
    // zone directly under the cargo bay with no overlap (see ROCKETS.top).
    height: 50,
    // UPSIDE DOWN. The frames are drawn with the pale hot core at the BOTTOM and
    // the orange tips at the TOP — a flame rising. Under a rocket it has to read
    // as fire being pushed downward, so it is mirrored vertically. With originY 0
    // the flip hinges on the sprite's TOP edge, which is the anchor against the
    // engine, so the plume still hangs from the right place.
    flipY: true,
    // A small overlap UP into the body, so the flame tucks under the engine
    // instead of hanging below a visible gap.
    yOffset: -6,
    // Anchors the plume's TOP edge to the engine.
    originY: 0,
    // Centred under the engine, as a fraction of each rocket zone's width.
    xFrac: 0.5,
    // Breathing pulse on top of the frame animation. Both are relative to the
    // stored base scale — a bare absolute scale would snap the art to native size.
    pulseTo: 1.06,
    pulseMs: 520,
    // Sideways flutter, on its own period so the two flames never mirror in sync.
    swayPx: 2,
    swayMs: 760,
    alpha: 0.95,
    // NEGATIVE delays start each flame mid-cycle, so they are never
    // frame-synchronised with each other.
    startDelayRedMs: -180,
    startDelayBlueMs: -520,
  },
  // States.
  //
  // The highlight ring follows the art's silhouette, which is a rounded rect by
  // eye. The radii live here because the old ones were borrowed from the deleted
  // drawn body.
  ringRadiusTop: 44,
  ringRadiusBottom: 20,
  matchedRingW: 6,
  matchedColor: 0x6ee7b7,
  shakePx: 8,
  shakeMs: 480,
  pressScale: 0.98,
  pressMs: 90,
};

// ---------------------------------------------------------------------------
// CARGO PIECES — one tappable square per unit.
//
// Pieces are TAPPED, not dragged: tap a piece in the bay and it flies to a
// rocket; tap it in a rocket and it flies back. See the scene header for why
// this replaced the React version's drag-and-drop.
//
// `designSize` is the size the art is DRAWN at. A piece in the bay and a piece
// in a rocket are different sizes, so the container is SCALED from this base —
// and every tween multiplies the stored base scale rather than writing 1.
//
// PIECES ARE DRAGGED (and also tappable, for a child who would rather tap). The
// drag is a "copy" drag: the piece you grab stays where it is, translucent, and
// a lifted clone follows your finger, so letting go somewhere invalid can never
// lose or duplicate cargo — the clone is simply tweened back and discarded.
// ---------------------------------------------------------------------------
export const PIECE = {
  // ABOVE THE ROCKET HIT RECTS (ROCKETS.depth + 3 = 25). That ordering IS the
  // mechanic: a piece inside a rocket must win the hit test, or tapping it to
  // send it back would hit the rocket underneath and add another piece instead.
  // The bay's hit rect is at BAY.depth = 20, so the same depth works there too.
  depth: 40,
  // Raised again while a piece is in flight, so it passes over the other pieces.
  liftDepth: 50,
  designSize: 54,
  radius: 14,
  fill: 0xffffff,
  fillAlpha: 0.26,
  borderW: 2,
  borderColor: 0xffffff,
  borderAlpha: 0.5,
  // BIGGER GLYPH (30 -> 38 -> 44 -> 54). The emoji is what the child actually
  // recognises, so it is allowed to fill the pill almost completely rather than
  // be shrunk to fit inside it. In-rocket pieces are 82px, so at 54 the glyph
  // reads as the subject and the square as its frame.
  emojiSize: '54px',
  // TEXTURE PADDING, and this is what stops the glyph being CLIPPED at the top.
  //
  // A Phaser Text is painted into a canvas texture sized from the font's metrics,
  // but an emoji sits TALLER than the measured ascent — the ones with debris or a
  // glow above them, like ☄️ and 🛸, lose their tops. Padding grows the texture
  // box so the whole glyph is inside it. The shared loading scene uses the same
  // trick for its bouncing emoji.
  //
  // It is applied TOP AND BOTTOM so the glyph stays optically centred: padding on
  // one side only would shove the art off-centre inside its pill.
  emojiPadY: 10,
  // The flight to its new home. Fast enough not to feel sluggish, slow enough
  // that the child can follow WHICH piece moved.
  flyMs: 240,
  // A small hop on landing, so the destination reads as accepting the piece.
  landScale: 1.1,
  landMs: 130,

  // ---- DRAG ----
  // How far the finger must travel before a press becomes a DRAG. Below this the
  // gesture resolves as a TAP (which still works). 8px is small enough that a
  // deliberate drag is never mistaken for a tap, and large enough that a slightly
  // wonky tap is never mistaken for a drag.
  dragThresholdPx: 8,
  // The clone is drawn bigger than the piece it came from, so it reads as lifted
  // off the board and is easier to see under a finger. Multiplied by the base
  // scale, never written as a bare absolute.
  dragLiftScale: 1.15,
  // The piece left behind dims, so it is obvious which piece is in flight.
  dragSourceAlpha: 0.25,
};

// ---------------------------------------------------------------------------
// DROP ZONES — what counts as "over a rocket" while dragging.
//
// A drag snaps to a rocket when the FINGER is inside that rocket's body OR
// within `snapMarginPx` of it. The generous margin is deliberate: a child
// releasing just past the rocket's edge still lands the piece, which is the
// single most common way a drag "fails" for small hands.
// ---------------------------------------------------------------------------
export const DROP = {
  // 44px is deliberately generous: releasing just past a rocket's edge still
  // lands the piece, which is the most common way a drag "fails" for small hands.
  snapMarginPx: 44,
  // The ring the target rocket draws while the drag is over it.
  // THIN AND FAINT: a hint, not a frame.
  //
  // At 7px and full opacity the highlight read as a hard border drawn ON the
  // rocket, competing with the art. 3px at 55% reads as "this is where it will
  // land" without becoming part of the picture.
  ringW: 3,
  ringAlpha: 0.55,
};

// ---------------------------------------------------------------------------
// NUMBER HELPER — the "look up any number" 1..5 row, shown on target rounds.
// It is a reference tool, not a control: tapping a number spells it out.
// ---------------------------------------------------------------------------
export const HELPER = {
  depth: 25,
  // THE WORD ROW AND THE TILE ROW ARE SEPARATE BANDS, and that separation is the
  // fix for a real bug: they used to sit 22px apart, so the spelled-out word pill
  // (taller than 22px) painted ON TOP OF the number tiles and appeared wedged
  // between them.
  //
  // The gap between them is now sized from the word's actual height, so the pill
  // can never reach the tiles whatever the font does.
  hintY: 828,
  hintText: 'Pick a number below 👇',
  hintSize: '19px',
  hintColor: '#ffffff',
  hintAlpha: 0.75,
  // The word pill: BIGGER than before (22 -> 32px) and with real padding, because
  // it is the answer the child just looked up, not a caption.
  wordSize: '32px',
  wordColor: '#4338ca',
  wordFill: 0xeef2ff,
  wordPadX: 22,
  wordPadY: 8,
  wordRadius: 16,
  // The tile row. 62px tiles at 12px gaps span 5 x 62 + 4 x 12 = 358px, centred,
  // so the row reads as a deliberate control rather than five specks.
  //
  // Clearances: the fires end ≈826, so the word row at 828 starts just below them
  // and the tiles at 900 run 869..931 — under the toast at 958 and well above the
  // Check button at 1044.
  rowY: 900,
  rowGap: 12,
  tile: 62,
  tileRadius: 16,
  tileFill: 0xf1f5f9,
  tileActiveFill: 0x6366f1,
  tileTextActive: '#ffffff',
  tileTextColor: '#64748b',
  tileSize: '30px',
};

// ---------------------------------------------------------------------------
// ACTION — the Check button and the feedback toast above it.
// ---------------------------------------------------------------------------
export const ACTION = {
  depth: 55,
  buttonY: 1022,
  buttonLabel: 'Check my split! 🚀',
  buttonSize: '26px',
  buttonPadX: 32,
  buttonPadY: 14,
  buttonTop: 0xf472b6,
  buttonBottom: 0xec4899,
  buttonText: '#ffffff',
  buttonShadowDrop: 6,
  buttonShadowAlpha: 0.22,
  // The toast is pinned just above the button, clear of the helper row.
  toastY: 958,
  toastSize: '18px',
  toastPadX: 16,
  toastPadY: 7,
  toastRadius: 19,
  toastFill: 0xffffff,
  toastFillAlpha: 0.94,
  toastTextColor: '#4338ca',
  toastHoldMs: 2800,
  toastFadeMs: 220,
};

// ---------------------------------------------------------------------------
// SUCCESS CARD — the per-round overlay. Blasts in, states the split, then the
// child taps Next. The React version behaved the same way: it never advanced
// without an explicit tap, so a child is never pushed before they have looked.
// ---------------------------------------------------------------------------
export const SUCCESS = {
  depth: 90,
  scrimColor: 0x000000,
  scrimAlpha: 0.3,
  panelY: 540,
  panelW: 500,
  panelH: 360,
  panelRadius: 40,
  panelFill: 0xffffff,
  emojiY: -112,
  emojiSize: '68px',
  titleY: -44,
  titleSize: '36px',
  titleColor: '#f59e0b',
  bodyY: 18,
  bodySize: '22px',
  bodyColor: '#64748b',
  bodyWrap: 420,
  buttonY: 112,
  buttonLabel: 'Next mission ➡️',
  buttonLastLabel: 'See my results! 🏆',
  buttonSize: '24px',
  buttonPadX: 32,
  buttonPadY: 15,
  buttonTop: 0x4ade80,
  buttonBottom: 0x22c55e,
  buttonText: '#ffffff',
  buttonShadowDrop: 6,
  buttonShadowAlpha: 0.22,
  popMs: 280,
  popFromScale: 0.7,
  popEase: 'Back.easeOut',
};

// ---------------------------------------------------------------------------
// COMPLETE SCREEN — the results card after round 10.
// ---------------------------------------------------------------------------
export const COMPLETE = {
  depth: 95,
  panelY: 540,
  panelW: 540,
  panelH: 560,
  panelRadius: 40,
  panelFill: 0xffffff,
  panelFillAlpha: 0.95,
  emoji: '🚀',
  emojiSize: '80px',
  emojiY: -196,
  titleY: -112,
  titleSize: '34px',
  titleColor: '#1e293b',
  titleTemplate: (name) => `Mission complete, ${name}!`,
  titleWrap: 450,
  subtitleY: -50,
  subtitleSize: '22px',
  subtitleColor: '#64748b',
  subtitleTemplate: (stars, total) => `You earned ${stars} out of ${total} stars`,
  // The star meter, in the dark-on-white style.
  meterY: 8,
  meterW: 280,
  meterH: 16,
  meterRadius: 8,
  meterTrackColor: 0xe2e8f0,
  meterFillColor: 0xfbbf24,
  meterTextSize: '24px',
  meterTextColor: '#334155',
  meterTextGap: 16,
  // Buttons.
  buttonY: 110,
  buttonOffsetX: 124,
  buttonSize: '22px',
  buttonPadX: 26,
  buttonPadY: 15,
  buttonText: '#ffffff',
  buttonShadowDrop: 6,
  buttonShadowAlpha: 0.18,
  replayLabel: '🔁 Play again',
  replayTop: 0xf472b6,
  replayBottom: 0xec4899,
  homeLabel: '🏠 Back home',
  homeTop: 0x38bdf8,
  homeBottom: 0x0ea5e9,
  popMs: 320,
  popFromScale: 0.7,
  popEase: 'Back.easeOut',
};

// ---------------------------------------------------------------------------
// CONFETTI — short bursts from the shared baked piece textures and plain tweens,
// which is the cheap option for school tablets.
// ---------------------------------------------------------------------------
export const CONFETTI = {
  depth: 88,
  // Every piece is released from ABOVE the canvas, so the burst falls in rather
  // than materialising part-way down the screen.
  spawnYAboveMul: -0.06,
  spawnYSpreadPx: 60,
  spawnXMinFrac: 0.1,
  spawnXMaxFrac: 0.9,
  sizeMin: 10,
  sizeMax: 20,
  driftMaxPx: 70,
  spinMaxDeg: 200,
  fallMinMs: 1500,
  fallMaxMs: 2600,
  countRound: 44,
  countStreak: 90,
  countComplete: 120,
  // From this streak upwards a round gets the bigger burst (React did the same
  // at `streak >= 3`).
  streakForBigBurst: 3,
  colors: [0xf87171, 0x60a5fa, 0xfcd34d, 0xa78bfa, 0x34d399],
};

// ---------------------------------------------------------------------------
// SFX
// ---------------------------------------------------------------------------
export const SFX = {
  pop1Key: 'pop1',
  pop1Volume: 0.4,
  // The intro narration is the only voice on the start screen, so it is allowed to
  // sit above the music bed.
  introVolume: 0.85,
  wrongKey: 'wrong',
  wrongVolume: 0.5,
  bgMusicVolume: 0.22,
};

// ---------------------------------------------------------------------------
// START SCREEN — shown once, before round 1.
//
// The guide art is 1024x1536, i.e. a 2:3 portrait — the SAME ratio as the canvas,
// so it is drawn to cover the full screen with no letterboxing and no cropping.
// That is why this is a plain full-canvas image rather than a fitted one.
// ---------------------------------------------------------------------------
export const START = {
  depth: 200,
  // The play button is 550x200 (ratio 2.75). Sized by WIDTH so it keeps its shape,
  // and placed low but clear of the very bottom edge — a child holding a tablet
  // rests their thumb there.
  buttonWidth: 300,
  buttonYFrac: 0.84,
  // A slow breathing pulse, so the button reads as live without moving far enough
  // to make it hard to hit.
  pulseScale: 1.05,
  pulseMs: 1100,
  // Fade-out of the whole screen when Play is pressed. Short enough not to feel
  // like a loading gap.
  fadeOutMs: 320,
};
//
// The line is two recorded clips: a shared number word ("four") and this game's
// colour word ("red"). Played back-to-back they sound like two separate
// utterances, because each file carries a little silence — at the tail of the
// number, at the head of the colour.
//
// `overlapMs` fires the colour word BEFORE the number word finishes, so the two
// tails butt together and it reads as one phrase: "four-red".
// ---------------------------------------------------------------------------
export const VOICE = {
  // How much of the number clip's tail to give up.
  //
  // This is the ONE number to tune if the gap is still wrong. Too small and the
  // pause remains; too large and the number's own consonant gets clipped, which
  // sounds worse than a pause.
  //
  // 120 was audibly close but still left a gap; 200 tightens it further. The cap
  // in voice.js keeps the number word from being cut even if this is raised past
  // what the clip can spare.
  overlapMs: 200,
};

// ---------------------------------------------------------------------------
// FIRE — where the animated SVG goes, in the same internal 720x1080 pixels as
// everything else.
//
// WHY THIS IS HERE AND NOT IN THE SCENE. The fire is an animated SVG (SMIL, from
// a Lottie export). Phaser rasterises an SVG into a texture once and never runs
// its SMIL timeline, so a Phaser image of it is a frozen frame. It is therefore
// drawn by ThrusterOverlay.jsx in a DOM layer above the canvas. This block is the
// one place both sides agree on WHERE it goes:
//
//   • the scene reads it to park the overlay (fireAnchors) and to line the two
//     flames up with their rockets;
//   • the overlay renders <img> elements using it, scaled from internal px to
//     whatever the canvas actually occupies on screen.
//
// The values are derived from ROCKETS above, so moving the rockets moves the
// flames with them. Nothing here is a hand-tuned absolute that could drift.
// ---------------------------------------------------------------------------
export const FIRE = {
  // Rendered HEIGHT in internal px. Kept well under the 76px the old sprite used:
  // this art is a detailed multi-layer flame, and at full size it competed with
  // the rocket rather than reading as its exhaust.
  height: 62,
  // A small overlap UP into the body, so the flame tucks under the engine
  // instead of hanging below a visible gap.
  yOffset: -6,
  // Centred under the engine, as a fraction of each rocket zone's width.
  xFrac: 0.5,
  // A slow bright/dark pulse on top of the SVG's own frame animation. CSS only —
  // `opacity` and `transform` are the two properties that stay on the compositor.
  pulseMs: 900,
  pulseMinOpacity: 0.82,
  pulseMaxOpacity: 1,
  // A gentle sway so the two flames are not perfectly mirrored. In internal px.
  swayPx: 2,
  swayMs: 1400,
  // The results screen covers the play area, so the overlay is hidden then rather
  // than left running behind an opaque card.
  depthHint: 'above-canvas',
};
