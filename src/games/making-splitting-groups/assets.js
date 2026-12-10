// assets.js
// Making & Splitting Groups (Captain Nova's Cargo Split) — the single place
// this game's asset URLs live.
//
// NO IMAGES AND NO SPRITESHEET. Everything in the canvas — the rockets, the
// cargo, the balance scale, the cards — is drawn Graphics, emoji and Fredoka
// text, because that is what the React version was.
//
// THE ROCKET FIRE IS NOT HERE, DELIBERATELY. It is an animated SVG (a Lottie
// export using SMIL), and Phaser rasterises an SVG into a texture ONCE — the SMIL
// timeline inside it is never run, so it would load as a frozen single frame.
// Browsers DO animate SMIL in an <img>, so the fire lives in a DOM layer above
// the canvas instead. See ThrusterOverlay.jsx and the note in tuning.js (FIRE).
//
// KEYED BY SHARED/CROSS-GAME FILES ONLY. The SFX below are the same clips every
// other game loads from /PhaserAssets/, and the music bed is the shared loop, so
// nothing here is a new download the child waits on.
//
// NO VOICE LINES. The React version spoke its prompts with the browser's
// speechSynthesis, which is never used in these Phaser games (OS voice quality
// and availability vary wildly, and it cannot be mixed or muted per game). There
// is no pre-recorded line to port, so the prompt is read off the mission card
// instead. See the note in GameScene.js.

// Cloudinary images are served through f_auto and q_auto so the browser gets the
// smallest format it supports. NEVER wrap an .svg with this: f_auto can serve an
// SVG as a rasterised WebP, which would strip any animation along with the vector.
export const cld = (url) => url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');

// ---- THE ROCKET FIRE ----------------------------------------------------------
//
// 26 PNG frames, played as a Phaser animation inside the scene — the path the SVG
// could never take, because Phaser rasterises an SVG once and never runs the SMIL
// timeline inside it.
//
// THE URLS ARE LISTED EXPLICITLY, AND THAT IS NOT LAZINESS. Cloudinary appends a
// per-file hash AND a per-file version to every upload — `frame_0001_w8bbt4.png`
// at `v1796632067`, `frame_0009_gvibfr.png` at `v1796632066` — so neither the hash
// nor the version is predictable from one frame to the next. There is no pattern
// to derive, which was confirmed the hard way: a patterned guess returned 404 for
// every frame while these return 200.
//
// ORDER IS THE IDENTITY. The array index IS the frame number, so re-ordering or
// removing an entry changes the animation. Verified: frames 1, 13 and 26 each
// return 200 image/png, ~16 KB apiece (≈420 KB for the sequence).
// The number-word clips (one..ten) are shared, not duplicated here: they come from
// @/phaser/common/numbersVoice via NUMBERS_VOICE_MANIFEST. Game.jsx adds them to
// the preload list, and voice.js reads them by their `voice-<word>` keys.
export const FIRE = {
  // 1-indexed in the source, but stored 0-indexed here so the array index and the
  // animation frame number are the same thing with no off-by-one to remember.
  frames: [
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632067/frame_0001_w8bbt4.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632080/frame_0002_pue1dx.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632081/frame_0003_bthata.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632082/frame_0004_mq8boy.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632082/frame_0005_s3fr6n.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632083/frame_0006_lhicxs.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632084/frame_0007_g2j8zu.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632085/frame_0008_gvguco.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632066/frame_0009_gvibfr.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632067/frame_0010_gyzd1r.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632067/frame_0011_pycf01.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632068/frame_0012_i4qwse.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632069/frame_0013_xezbgg.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632070/frame_0014_padz72.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632070/frame_0015_lk0t7u.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632071/frame_0016_z6mxgh.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632072/frame_0017_zkfsu1.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632073/frame_0018_ipecnb.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632073/frame_0019_sywdgo.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632074/frame_0020_iju39f.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632075/frame_0021_f6nvdg.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632076/frame_0022_dwrkae.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632077/frame_0023_uhmqgn.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632078/frame_0024_zriwjl.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632078/frame_0025_exlk69.png'),
    cld('https://res.cloudinary.com/hijmipga/image/upload/v1796632079/frame_0026_qhqszx.png'),
  ],
  // Playback rate. The source ran 26 frames over 1.083s ≈ 24 fps; 22 is a touch
  // slower so the flame reads as burning rather than flickering.
  frameRate: 22,
};

// ---- THE ROCKET BODIES --------------------------------------------------------
//
// Two 400x400 RGBA PNGs, identical in layout, differing only in colour. Their
// geometry was MEASURED from the pixels rather than guessed (see ROCKETS.image in
// tuning.js, which records the same numbers):
//
//   opaque art        y   8..391     (384 tall, x spans the full 400)
//   white cabin       x  11..388,  y  15..363   (the area cargo sits in)
//   cabin centre      x 199.5,      y 189
//   NOZZLE CENTRE     x 200.0       ← exactly the middle, so the art needs no
//                                       horizontal nudge and the fire is a plain
//                                       x-centre anchor
//
// The surround is fully transparent, so the rocket can overlap the sky without a
// matte, and the drawn Graphics body, its baked-in fins and its fake porthole are
// all removed — any of those left in place would draw a duplicate shape on top of
// the real art.
export const IMAGES = {
  rocketRed: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796636635/red_rocket_iq9nm4.png'
  ),
  rocketBlue: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796636634/blue_rocket_vjcqam.png'
  ),
  // The character beside the mission card. A 400x400 RGBA PNG, drawn as a Phaser
  // Image (see NOVA in tuning.js) — replacing the spaceman emoji.
  octopus: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796644968/octopus_10_hsgk6w.png'
  ),
};

export const AUDIO = {
  // Looping bed. Loaded + looped by ensureBgMusic() from the scene.
  bgMusic: 'https://res.cloudinary.com/hijmipga/video/upload/v1790786420/game12bg_vhxokd.mp4',

  // Shared cross-game SFX.
  pop1: '/PhaserAssets/pop_fx/pop-1.mp3',
  wrong: '/PhaserAssets/wrong.wav',

  // THE COLOUR WORDS, spoken after a count: "four ... red".
  //
  // These are the only lines this game owns. The NUMBERS (one..ten) come from the
  // shared map in @/phaser/common/numbersVoice, so there is no second copy of them
  // here — see voice.js for the chain.
  voiceRed: 'https://res.cloudinary.com/hijmipga/video/upload/v1796905440/red_kymqp1.mp3',
  voiceBlue: 'https://res.cloudinary.com/hijmipga/video/upload/v1796905440/blue_mr6nps.mp3',

  // THE ROUND PROMPTS. Played once at the start of each round and replayed by
  // tapping the octopus.
  //
  // 'free' and 'half' are complete sentences. The two 'target' clips are only the
  // FIRST HALF of their sentence ("Red needs"), so the number word is chained onto
  // them — see speakPrompt in voice.js.
  voiceAnyWay:
    'https://res.cloudinary.com/hijmipga/video/upload/v1796907150/any_way_lkn0gs.mp3',
  voiceEvenly:
    'https://res.cloudinary.com/hijmipga/video/upload/v1796907148/evenly_al1qxj.mp3',
  voiceRedNeeds:
    'https://res.cloudinary.com/hijmipga/video/upload/v1796907146/red_needs_d1ocm0.mp3',
  voiceBlueNeeds:
    'https://res.cloudinary.com/hijmipga/video/upload/v1796907146/blue_needs_taj19u.mp3',

  // The START SCREEN narration. Plays over the guide image and is cut the moment
  // Play is pressed.
  introVoice:
    'https://res.cloudinary.com/hijmipga/video/upload/v1796909532/making_and_splitting_intro_ydeatd.mp3',
};

// ---- START SCREEN ART ---------------------------------------------------------
//
// The guide image is a full-bleed backdrop carrying its own framing and text, so it
// is drawn to COVER the canvas rather than fitted inside it — fitting would leave
// bars and shrink its text.
// THE KEY NAMES ARE THE TEXTURE KEYS the scene looks up, so they must match the
// strings in GameScene exactly. `startGuide` rather than `guide` because a bare
// 'guide' is generic enough to collide with another game's manifest in a shared
// cache, and the mismatch is invisible — Phaser just draws nothing.
export const START_ART = {
  startGuide:
    'https://res.cloudinary.com/hijmipga/image/upload/v1796909441/Space_Grouping_Adventure_Guide_1_vwo1is.png',
  playButton:
    'https://res.cloudinary.com/hijmipga/image/upload/v1796898157/Play_Button_epzss9.png',
};

// Phaser chooses a codec from the URL and does not trust Cloudinary "video"
// uploads as audio on its own, and '.mp4' is not in its default audio-extension
// list at all — a bare URL can be silently skipped by the loader. Every clip
// hosted that way is pinned to mp3 explicitly.
const AUDIO_TYPE_OVERRIDES = {
  bgMusic: 'mp3',
  // Cloudinary serves these from /video/upload/, which Phaser does not trust as
  // audio from the URL alone — pinned explicitly like every other clip here.
  voiceRed: 'mp3',
  voiceBlue: 'mp3',
  voiceAnyWay: 'mp3',
  voiceEvenly: 'mp3',
  voiceRedNeeds: 'mp3',
  voiceBlueNeeds: 'mp3',
  introVoice: 'mp3',
};

// The Phaser texture key for frame `i`. Kept in one function so the loader and the
// scene cannot disagree about the naming.
export const fireFrameKey = (i) => `fire-${i}`;

// Flattened manifest for BasePreloadScene({ assets: ASSET_MANIFEST }).
export const ASSET_MANIFEST = [
  ...Object.entries(IMAGES)
    .filter(([, url]) => url)
    .map(([key, url]) => ({ type: 'image', key, url })),
  // The 26 fire frames, as plain images. Each becomes its own texture under
  // `fire-0` … `fire-25`; the scene assembles them into one animation.
  ...FIRE.frames.map((url, i) => ({ type: 'image', key: fireFrameKey(i), url })),
  // The start screen's two images. Declared here as well as exported above,
  // because ASSET_MANIFEST is what the preload actually reads — an export alone
  // would leave the keys undefined at runtime (Phaser draws nothing for a missing
  // texture, which is easy to miss).
  ...Object.entries(START_ART).map(([key, url]) => ({ type: 'image', key, url })),
  ...Object.entries(AUDIO)
    .filter(([, url]) => url)
    .map(([key, url]) => {
      const overrideType = AUDIO_TYPE_OVERRIDES[key];
      return {
        type: 'audio',
        key,
        url: overrideType ? [{ type: overrideType, url }] : url,
      };
    }),
];
