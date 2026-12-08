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

export const AUDIO = {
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
};

// Phaser picks a codec from the URL and does not trust Cloudinary "video"
// uploads as audio on its own, and '.mp4' is not in its default audio-extension
// list at all — a bare URL can be silently skipped by the loader. Every clip
// hosted that way is pinned to mp3 explicitly.
const AUDIO_TYPE_OVERRIDES = {
  bgMusic: 'mp3',
  success: 'mp3',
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
