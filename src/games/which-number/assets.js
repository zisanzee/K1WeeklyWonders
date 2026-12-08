// assets.js
// Which Number? (Ollie's Number Reef) — the single place this game's remote
// asset URLs live.
//
// One image (Ollie the octopus) and the six voice lines. The rest of the sea —
// gradient, bubbles, fish, floor, plants — is drawn at runtime from tuning.js.
//
// The number-word clips (one..ten) are NOT here: they live in the shared
// @/phaser/common/numbersVoice map and are added to the manifest there.

// Cloudinary images are served through f_auto,q_auto so the browser gets the
// smallest format it supports.
const cld = (url) => url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');

export const IMAGES = {
  // Ollie, replacing the old 🐙 emoji. Keyed `octopus` and referenced from
  // OLLIE.imageKey in tuning.js.
  octopus: cld('https://res.cloudinary.com/hijmipga/image/upload/v1796218496/octopus_zackvp.png'),
};

// Prompt + result + completion voice lines, keyed exactly as voice.js expects.
export const AUDIO = {
  whatNumberBefore:
    'https://res.cloudinary.com/hijmipga/video/upload/v1785349243/What_number_comes_right_before_blbbby.mp3',
  whatNumberAfter:
    'https://res.cloudinary.com/hijmipga/video/upload/v1785349243/What_number_comes_right_after_hbgthx.mp3',
  comesRightBefore:
    'https://res.cloudinary.com/hijmipga/video/upload/v1785349243/comes_right_before_pafkn9.mp3',
  comesRightAfter:
    'https://res.cloudinary.com/hijmipga/video/upload/v1785349243/comes_right_after_pyvinm.mp3',
  notQuite:
    'https://res.cloudinary.com/hijmipga/video/upload/v1785349242/Not_quite_try_again_oyopho.mp3',
  completion:
    "https://res.cloudinary.com/hijmipga/video/upload/v1785349242/You_re_a_number-line_explorer_Amazing_job_hivx6k.mp3",

  // Shared cross-game SFX and the looping bed.
  bgMusic: 'https://res.cloudinary.com/hijmipga/video/upload/v1790786420/game12bg_vhxokd.mp4',
  pop1: '/PhaserAssets/pop_fx/pop-1.mp3',
};

// Phaser picks a codec from the URL and does not trust Cloudinary "video"
// uploads as audio on its own — every clip above is one, so they are pinned to
// mp3 explicitly rather than relying on the extension.
const AUDIO_TYPE_OVERRIDES = {
  whatNumberBefore: 'mp3',
  whatNumberAfter: 'mp3',
  comesRightBefore: 'mp3',
  comesRightAfter: 'mp3',
  notQuite: 'mp3',
  completion: 'mp3',
  bgMusic: 'mp3',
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
