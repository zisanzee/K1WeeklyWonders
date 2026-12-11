// assets.js
// Comparing Quantities (Teddy's Picnic Adventure) — the single place this
// game's remote asset URLs live.
//
// TWO IMAGES: the basket and the picnic-park background. Everything else —
// Teddy and the picnic items — is still drawn at runtime, because a glyph costs
// no download and that is what the school tablets need.
//
// The basket used to be a hand-drawn rounded rect with a lime gradient, a weave
// pattern and a rim band, all painted with Graphics. That is now replaced by
// real art, which reads far better and removes ~40 lines of drawing code.
//
// The spoken NUMBER WORDS (one..ten) are NOT here — they live in the shared
// @/phaser/common/numbersVoice map and are added to the manifest in Game.jsx,
// because the numeral rounds confirm their answer by chaining two spoken
// numbers.
//
// WHY THERE ARE NO SENTENCE CLIPS
// -------------------------------
// The React version spoke every sentence with speechSynthesis. TTS is never used
// in these Phaser games (it is unreliable on school tablets), and no recorded
// clips exist for "Which basket has fewer sandwiches?" — so the rule from
// count-and-win applies: every sentence that used to be SPOKEN is now PRINTED,
// in the same wording, in the prompt bubble and on the success card. Only the
// numerals stay audio, because those chain the shared number words.

// Cloudinary images are served through f_auto,q_auto so the browser gets the
// smallest format it supports.
const cld = (url) => url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');

export const IMAGES = {
  // THE START / INSTRUCTION SCREEN, shown once before the game begins.
  //
  // 720x1080 — EXACTLY the canvas size, so it fills with no scaling and no crop
  // at all (cover scale is 1.0). Drawn by StartScene.
  guide: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1797010444/comparing_quantities_updated_instructions_720x1080_1_cktyup.png'
  ),

  // The Play button art (550x200, transparent surround). Its HEIGHT is tuned and
  // its width follows the art's 2.75 aspect, so it is never squashed.
  playButton: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796898157/Play_Button_epzss9.png'
  ),

  // THE FULL-CANVAS BACKGROUND. 1024x1536 — exactly 2:3, the same shape as the
  // 720x1080 canvas, so it fills with nothing cropped.
  //
  // It is OPAQUE and already painted with the trees, hills, fence, clouds and
  // picnic blanket, which is why the scene no longer draws a sky gradient or the
  // emoji clouds/sparkles: they were scenery for a blank sky, and over painted
  // clouds they read as a second, mismatched background.
  //
  // Referenced from BACKGROUND_ART.imageKey in tuning.js.
  background: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1797006880/Sunny_Cartoon_Picnic_Park_1_thevrb.png'
  ),

  // TEDDY — the mascot who asks every question. Keyed `teddy` and referenced
  // from TEDDY.imageKey in tuning.js.
  //
  // He REPLACES the \uD83E\uDDF8 emoji. Drawn as an image he can be far larger
  // than a glyph (about 2x, measured on the ink not the font box), the artwork
  // carries its own straw hat / gingham scarf / picnic basket, and the
  // transparent margins above and below him are what let him be tall without
  // being wide — a glyph could never do that.
  teddy: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1797007021/Cheerful_Teddy_Bear_Picnic_Mascot_1_j4lfvc.png'
  ),

  // THE basket, used for BOTH the answer cards and Teddy's reference basket, so
  // every basket in the game is literally the same artwork. Keyed `basket` and
  // referenced from BASKET_ART.imageKey in tuning.js.
  //
  // Transparent surround, so it sits on the sky without a matte.
  basket: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1797006146/basket_1_2_b7lyeh.png'
  ),
};

// THE SPOKEN PROMPTS, one clip per QUESTION.
//
// These are the QUESTIONS themselves ("which basket has more?"), not the item or
// the number — which is why seven clips cover every round in the game. The item
// word and the amounts are PRINTED in the bubble; what a child who cannot yet
// read needs most is the comparison word, and that is what is spoken.
//
// Keys are `prompt-<x>` so they can never collide with a game's own keys or with
// numbersVoice's `voice-<x>`. Resolved per round by promptVoiceKey() in levels.js.
export const PROMPT_AUDIO = {
  'prompt-more': 'https://res.cloudinary.com/hijmipga/video/upload/v1797012381/more_fuyvko.mp3',
  'prompt-fewer':
    'https://res.cloudinary.com/hijmipga/video/upload/v1797012382/fewer_ui57ou.mp3',
  'prompt-same': 'https://res.cloudinary.com/hijmipga/video/upload/v1797012345/same_wysxjd.mp3',
  'prompt-most': 'https://res.cloudinary.com/hijmipga/video/upload/v1797012326/most_gdn72s.mp3',
  'prompt-fewest':
    'https://res.cloudinary.com/hijmipga/video/upload/v1797012325/fewest_wlt2ea.mp3',
  'prompt-bigger':
    'https://res.cloudinary.com/hijmipga/video/upload/v1797012324/bigger_qbirgb.mp3',
  'prompt-smaller':
    'https://res.cloudinary.com/hijmipga/video/upload/v1797012324/smaller_zclgkk.mp3',
};

export const AUDIO = {
  // The spoken prompts, spread in so they go through the same manifest path and
  // the same codec pinning as everything else.
  ...PROMPT_AUDIO,

  // Looping bed. Loaded + looped by ensureBgMusic().
  //
  // STARTED ON THE START SCREEN, NOT WHEN PLAY IS TAPPED — see StartScene.create.
  // ensureBgMusic() reuses this one Sound across scenes, so the bed runs
  // continuously from the instruction screen into round 1 with no seam.
  bgMusic: 'https://res.cloudinary.com/hijmipga/video/upload/v1790786420/game12bg_vhxokd.mp4',

  // THE START-SCREEN NARRATION, played ONLY on the instruction screen and STOPPED
  // the moment Play is pressed.
  //
  // Deliberately NOT routed through ensureBgMusic(): that helper is for a looping
  // bed and survives scene changes, so an intro run through it would keep talking
  // over round 1. StartScene owns this Sound handle and destroys it on the way out.
  intro:
    'https://res.cloudinary.com/hijmipga/video/upload/v1797010739/comparing_quantities_intro_whuvjl.mp3',

  // THE SHARED CROSS-GAME SFX. Same keys and same files every other game uses,
  // so `sound.play('wrong')` sounds identical here.
  //
  // `pop1` is a light tap, `pop2` is the round-complete chime, `pop3` is a
  // general-purpose pop. None of them is a tune.
  pop1: '/PhaserAssets/pop_fx/pop-1.mp3',
  pop2: '/PhaserAssets/pop_fx/pop-2.mp3',
  pop3: '/PhaserAssets/pop_fx/pop-3.mp3',
  wrong: '/PhaserAssets/wrong.wav',
};

// Phaser picks a codec from the URL and does not trust Cloudinary "video"
// uploads as audio on its own — `.mp4` in particular is not in its default
// audio-extension list at all, so a bare URL can be silently skipped by the
// loader. Every clip hosted that way is pinned explicitly.
const AUDIO_TYPE_OVERRIDES = {
  bgMusic: 'mp3',
  intro: 'mp3',
  // Every Cloudinary "video" upload needs its type pinned explicitly.
  ...Object.fromEntries(Object.keys(PROMPT_AUDIO).map((key) => [key, 'mp3'])),
};

// Flattened manifest for BasePreloadScene({ assets: ASSET_MANIFEST }).
export const ASSET_MANIFEST = [
  ...Object.entries(IMAGES)
    .filter(([, url]) => url)
    .map(([key, url]) => ({ type: 'image', key, url })),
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
