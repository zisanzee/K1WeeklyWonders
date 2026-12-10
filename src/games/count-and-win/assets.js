// assets.js
// Count & Win! (Harvest Challenge) — the single place this game's remote asset
// URLs live.
//
// Two images and the audio. Every harvest piece is still an emoji glyph drawn by
// the scene, which keeps the download tiny for a school tablet; what is loaded is
// the painted meadow backdrop, the basket, the looping music bed and the three
// shared cross-game SFX.
//
// The number-word clips (one..ten) are NOT here — they live in the shared
// @/phaser/common/numbersVoice map and are added to the manifest in Game.jsx,
// because the basket count speaks them.

// Cloudinary images are served through f_auto,q_auto so the browser gets the
// smallest format it supports.
const cld = (url) => url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');

export const IMAGES = {
  // THE START / INSTRUCTION SCREEN, shown once before the game begins.
  //
  // 1024x1536 — EXACTLY the canvas's 2:3 portrait aspect, so it fills the canvas
  // with no cropping and no letterboxing. Drawn by StartScene.
  guide: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796901247/Count_and_Win__Farm_Tutorial_1_yniytj.png'
  ),
  // The Play button art (550x200, transparent surround). Its HEIGHT is tuned and
  // its width follows the art's aspect, so it is never squashed.
  playButton: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796898157/Play_Button_epzss9.png'
  ),
  // The painted meadow, drawn full-bleed behind everything. Keyed `background`
  // and referenced from SKY.imageKey in tuning.js.
  background: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796734486/Pastel_Farm_Meadow_Game_Background_xphe3m.png'
  ),
  // Farmer Finn, replacing the 👨‍🌾 emoji. Keyed `farmer` and referenced from
  // HERO.farmerImageKey in tuning.js.
  //
  // A 360x450 portrait cut-out (aspect h/w 1.25) with a transparent surround, so
  // it sits on the card without a matte. Its height is what is tuned, not its
  // width: the scene derives the width from the art's own aspect (see
  // buildHero), so this art can be swapped for a differently-shaped farmer
  // without squashing him.
  farmer: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796736242/farmer_1_kmk9lj.png'
  ),
  // The wicker basket, replacing the drawn lime panel as the basket's body.
  // Keyed `basket` and referenced from PANEL.basketImageKey in tuning.js.
  //
  // The art has a transparent surround, so it can sit over the meadow without a
  // matte. Its usable interior was MEASURED from the pixels rather than guessed
  // (see PANEL.basketContent in tuning.js, which records the same numbers), so the
  // pieces land inside the weave rather than on its rim.
  basket: cld(
    'https://res.cloudinary.com/hijmipga/image/upload/v1796734485/basket_1_1_zobkes.png'
  ),
};

// THE SPOKEN PROMPT, AS PRE-RECORDED CLIPS.
//
// The prompt is a CHAIN of three clips: "Farmer Finn needs", then the shared spoken
// number word (one..ten, from @/phaser/common/numbersVoice), then the item. Keys
// are `prompt-<x>` so they can never collide with a game's own audio keys or with
// numbersVoice's `voice-<x>`.
//
// FIVE ITEMS HAVE NO CLIP YET — grapes, cherries, broccoli, corn and garlic. The
// chain is built to tolerate that (see promptClips in levels.js): a round that needs
// a missing clip speaks the phrase and the number and then stops, rather than
// falling silent or stalling. Add the URL here and the round picks it up with no
// other change.
export const PROMPT_AUDIO = {
  'prompt-farmer-finn-needs':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796903903/farmer_finn_needs_zsrxyb.mp3',

  'prompt-apples':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904425/apples_hhairr.mp3',
  'prompt-bananas':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904425/bananas_mkd7fr.mp3',
  'prompt-strawberries':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904423/strawberries_qlyh2z.mp3',
  'prompt-oranges':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904424/oranges_rrbnpe.mp3',
  'prompt-peaches':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904422/peaches_urjccm.mp3',
  'prompt-lemons':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904421/lemons_gwgxvk.mp3',
  'prompt-carrots':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904420/carrots_grlczc.mp3',
  'prompt-tomatoes':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904419/tomatoes_qiblvj.mp3',
  'prompt-potatoes':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904419/potatoes_vcukby.mp3',
  'prompt-cucumbers':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904418/cucumbers_ns2m2g.mp3',
  'prompt-eggplants':
    'https://res.cloudinary.com/hijmipga/video/upload/v1796904418/eggplants_zpiybg.mp3',
};

export const AUDIO = {
  // The spoken prompt clips. Spread in so they go through the same manifest path and
  // the same codec pinning as everything else.
  ...PROMPT_AUDIO,

  // Looping bed. Loaded + looped by ensureBgMusic() from the scene.
  bgMusic: 'https://res.cloudinary.com/hijmipga/video/upload/v1790786420/game12bg_vhxokd.mp4',

  // THE SHARED CROSS-GAME SFX. Same keys and same files every other game uses,
  // so `scene.sound.play('wrong')` sounds identical here.
  //
  // `pop1` / `pop2` / `pop3` are the three general-purpose pops from the shared
  // pop_fx bank — pick up, place, light tap. NONE of them is a tune.
  pop1: '/PhaserAssets/pop_fx/pop-1.mp3',
  pop2: '/PhaserAssets/pop_fx/pop-2.mp3',
  pop3: '/PhaserAssets/pop_fx/pop-3.mp3',
  wrong: '/PhaserAssets/wrong.wav',

  // THE ROUND-COMPLETE JINGLE, on its own key.
  //
  // This used to be called `pop2`, which was simply a lie: `dropKey` pointed at it,
  // so every piece dropped in the basket played the SUCCESS TUNE — a fanfare on
  // every single piece of fruit. It is a distinct event and now has a distinct
  // name, so it can only ever fire from playSuccess().
  success:
    'https://res.cloudinary.com/hijmipga/video/upload/v1790786703/success_-_Sound_Effect_n4qnDaSidJs_-cut-1790786683179_paqgqf.mp3',

  // THE INTRO NARRATION, played on the start screen only.
  //
  // Deliberately NOT started through ensureBgMusic(): this is a one-shot voice
  // track, and the looping bed must not begin until the child has actually tapped
  // Play. StartScene plays it and stops it on the tap (see StartScene.releaseIntro).
  intro:
    'https://res.cloudinary.com/hijmipga/video/upload/v1796901830/Count_and_win_intro_o9bzfb.mp3',
};

// Phaser picks a codec from the URL and does not trust Cloudinary "video"
// uploads as audio on its own, and '.mp4' is not in its default audio-extension
// list at all — a bare URL can be silently skipped by the loader. Every clip
// hosted that way is pinned to mp3 explicitly.
// Every Cloudinary "video" upload needs its type pinned — Phaser will not infer
// audio from the URL, and a bare .mp3 URL on that host can be silently skipped.
const AUDIO_TYPE_OVERRIDES = {
  bgMusic: 'mp3',
  success: 'mp3',
  intro: 'mp3',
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
