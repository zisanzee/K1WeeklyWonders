// voice.js
// Count & Win! — the spoken basket count.
//
// The React version spoke every sentence with speechSynthesis. TTS is never used
// in these Phaser games, so every sentence is now PRINTED (the farmer's request
// on the target card, the correction in the toast, the result on the success
// card). The ONE thing that stays audio is the running COUNT: hearing "three"
// as the third item lands is the counting scaffold, and it exists as real
// pre-recorded audio (see @/phaser/common/numbersVoice, whose clips are added to
// the manifest in Game.jsx).
//
// WHY THIS IS NOT playNumberVoice() FROM THE SHARED MODULE
// ------------------------------------------------------
// That helper is fire-and-forget and keeps its "currently playing" handle in a
// single window global, so it has no way to stop the clip when the scene shuts
// down. A Phaser SoundManager is per-Game, not per-Scene, so a clip started here
// would outlive the scene, keep talking over the Home page, and — worse — be
// tracked by that global on the return trip to this game. This player owns its
// own handle and destroys it on teardown.
import { NUMBER_WORDS } from '@/games/count-and-win/levels';
import { VOICE } from '@/games/count-and-win/tuning';

// numbersVoice keys its clips `voice-one` .. `voice-ten`; NUMBER_WORDS[0] is
// 'zero', which has no clip, so only 1..10 ever resolves to a key.
function numberKey(value) {
  const word = NUMBER_WORDS[value];
  return word && value >= 1 ? `voice-${word}` : null;
}

/**
 * Build a count speaker bound to one scene.
 *
 * @param {Phaser.Scene} scene
 * @returns {{ speakCount: (value: number) => void, stop: () => void }}
 */
export function createCountVoice(scene) {
  let current = null;

  function stop() {
    if (!current) return;
    current.stop();
    current.destroy();
    current = null;
  }

  return {
    /**
     * Says "three" for a basket holding three items.
     *
     * The previous clip is stopped first: a child tapping quickly must hear the
     * LATEST count, not a queue of every count they passed through. A missing
     * clip is skipped silently rather than throwing, so a failed download
     * degrades the count to silence instead of breaking the round.
     */
    speakCount(value) {
      stop();

      const key = numberKey(value);
      if (!key || !scene.cache.audio.exists(key)) return;

      const sound = scene.sound.add(key, { volume: VOICE.count });
      current = sound;
      sound.once('complete', () => {
        sound.destroy();
        if (current === sound) current = null;
      });
      sound.play();
    },

    stop,
  };
}
