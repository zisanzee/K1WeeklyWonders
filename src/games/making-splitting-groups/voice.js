// voice.js
// Making & Splitting Groups — the spoken count.
//
// ONE SENTENCE, TWO CLIPS: a number word followed by a colour word.
//
//   clips in the bay  ->  "four" ... "red"
//
// The number words are the SHARED ones from @/phaser/common/numbersVoice (keys
// `voice-one` .. `voice-ten`), and the two colour words are this game's own
// (see AUDIO in assets.js). There is deliberately no third copy of the numbers.
//
// WHY A CHAIN AND NOT TWO OVERLAPPING CLIPS: both clips route through ONE shared
// handle, so starting the colour word stops the number word unless the number has
// actually finished. The completion callback is the only thing that starts the
// second half — never a timeout, which would drift on a slow device.
import { isMuted } from '@/phaser/common/audioState';
import { VOICE } from '@/games/making-splitting-groups/tuning';

// The single audible line, if any. Module-level rather than per-scene because
// Phaser's SoundManager is per-Game: one handle genuinely covers the scene.
let current = null;

// Number word index -> the shared audio key. `numbersVoice` uses `voice-<word>`,
// and its word list is one..ten in order, so index n-1 gives the word.
const NUMBER_KEYS = [
  'voice-one',
  'voice-two',
  'voice-three',
  'voice-four',
  'voice-five',
  'voice-six',
  'voice-seven',
  'voice-eight',
  'voice-nine',
  'voice-ten',
];

// Which rocket a spoken count refers to. Kept as a lookup so the scene never
// spells a raw 'left'/'right' out loud.
const COLOUR_KEYS = {
  left: 'voiceRed',
  right: 'voiceBlue',
};

/**
 * Stops whatever is speaking, right now.
 *
 * Idempotent and try-wrapped: it is called from the round flow, from shutdown and
 * from the volume path, and any one of those running against an already-destroyed
 * sound must be a no-op rather than a throw.
 */
export function stopVoice() {
  if (!current) return;
  const { sound, timer } = current;
  current = null;

  // CANCEL A PENDING HANDOVER FIRST. If this line was still waiting to start its
  // second clip, that timer would otherwise fire AFTER the new line had begun and
  // stop it — the overlap makes this a real possibility, not a theoretical one.
  try {
    timer?.remove(false);
  } catch {
    // The scene's clock is already gone (shutdown) — nothing to cancel.
  }

  try {
    sound.stop();
    sound.destroy();
  } catch {
    // Already torn down by the scene shutdown — nothing to do.
  }
}

/** Is a line audible right now? Read by the scene so it can avoid stacking. */
export function isSpeaking() {
  return Boolean(current?.sound?.isPlaying);
}

/**
 * Plays one clip, then hands control to `next`.
 *
 * THE SINGLE PRIMITIVE. Every audible line goes through here, so "only one clip at
 * a time" is true by construction rather than by each caller remembering it.
 *
 * @param {Phaser.Scene} scene
 * @param {string} key        an audio key present in the cache
 * @param {function} [next]   called once the clip is done — see `handoverMs`
 * @param {object} [opts]
 *   { handoverMs }  milliseconds of the clip's TAIL to sacrifice: `next` fires that
 *                   far before the end instead of after it. Used to butt the next
 *                   word straight against this one.
 */
function playKey(scene, key, next, opts = {}) {
  if (!scene || !key || !scene.cache.audio.exists(key)) {
    next?.();
    return;
  }

  let sound;
  try {
    sound = scene.sound.add(key);
  } catch {
    next?.();
    return;
  }

  // ONE CHAIN AT A TIME. The outgoing clip is stopped here rather than in the
  // caller, so an overlapping handover cannot leave the previous sentence talking
  // underneath the new one.
  if (current?.sound && current.sound !== sound) {
    try {
      current.sound.stop();
      current.sound.destroy();
    } catch {
      /* already gone */
    }
  }
  current = { sound };

  const fireNext = () => {
    if (current?.sound === sound) current = null;
    try {
      sound.destroy();
    } catch {
      /* already gone */
    }
    next?.();
  };

  const handoverMs = Math.min(opts.handoverMs ?? 0, Math.max(0, (sound.duration || 0) * 1000 - 120));

  try {
    sound.play();
  } catch {
    current = null;
    try {
      sound.destroy();
    } catch {
      /* already gone */
    }
    next?.();
    return;
  }

  if (handoverMs > 0) {
    // START THE NEXT CLIP EARLY — the requested overlap.
    //
    // The recorded number clips carry a little silence at the tail and the colour
    // clips a little at the head, so waiting for `complete` produces a gap that
    // sounds like two separate utterances ("one ... red") instead of one phrase.
    // Firing `next` a fixed slice before the end overlaps the two tails.
    //
    // The cap above guarantees we never fire so early that the number word itself
    // is cut, even for a very short clip.
    //
    // THE TIMER IS TRACKED ON `current`. Because the handover fires BEFORE the clip
    // ends, the clip's own 'complete' never runs — and a timer left dangling would
    // fire a second handover later, destroying the colour sound it had only just
    // started. Tracking it lets the next playback (and stopVoice) cancel it.
    const pending = { sound, timer: null };
    current = pending;
    pending.timer = scene.time.delayedCall(sound.duration * 1000 - handoverMs, () => {
      pending.timer = null;
      fireNext();
    });
    return;
  }

  sound.once('complete', fireNext);
}

/**
 * Speaks "<count> <colour>" for one rocket.
 *
 * Called after a drag has RESOLVED, never during it, so a piece being carried
 * across the board does not chatter.
 *
 * @param {Phaser.Scene} scene
 * @param {'left'|'right'} side  which rocket the count belongs to
 * @param {number} count         the rocket's count AFTER the move (0..5);
 *                               a count of 0 is not spoken — there is nothing to
 *                               number, and "zero red" would be noise.
 */
export function speakCount(scene, side, count) {
  const colourKey = COLOUR_KEYS[side];
  if (!colourKey) return;

  // Counts in this game run 1..5, but the shared clips cover 1..10 and this guard
  // keeps a stray value from indexing past the array.
  if (!count || count < 1 || count > NUMBER_KEYS.length) return;

  // "four" ... "red" — the overlap absorbs the number clip's tail.
  playSequence(scene, [
    { key: NUMBER_KEYS[count - 1], handoverMs: VOICE.overlapMs },
    { key: colourKey },
  ]);
}

/**
 * The clips for one round's PROMPT, in order.
 *
 * Returned rather than played so the caller decides when — the scene starts it at
 * round open and replays it from the octopus, both through `playSequence`.
 *
 * Shapes:
 *   free    ["any way you like"]                                 one clip
 *   half    ["split evenly, red and blue the same amount"]        one clip
 *   target  ["red needs" + number] ... ["blue needs" + number]    two chained pairs
 *
 * The 'target' clips are only the first half of their sentence, so each is
 * followed immediately by the shared number word, overlapped exactly as the
 * spoken counts are.
 */
export function promptSequence(round) {
  if (!round) return [];

  if (round.mode === 'free') return [{ key: 'voiceAnyWay' }];
  if (round.mode === 'half') return [{ key: 'voiceEvenly' }];

  const redNumber = NUMBER_KEYS[(round.targetA || 0) - 1];
  const blueNumber = NUMBER_KEYS[(round.targetB || 0) - 1];

  const steps = [];
  if (redNumber) {
    steps.push({ key: 'voiceRedNeeds', handoverMs: VOICE.overlapMs });
    steps.push({ key: redNumber, handoverMs: VOICE.overlapMs });
  }
  if (blueNumber) {
    steps.push({ key: 'voiceBlueNeeds', handoverMs: VOICE.overlapMs });
    steps.push({ key: blueNumber });
  }
  return steps;
}

/**
 * Plays a list of clips back to back, each handing over to the next.
 *
 * ONE SEQUENCE AT A TIME: starting a sequence stops whatever was playing, so a
 * count spoken mid-prompt replaces it rather than talking over it.
 *
 * `onDone` fires when the LAST clip ends — including the case where a clip is
 * missing, so the caller's glow can never get stuck on.
 *
 * @param {Phaser.Scene} scene
 * @param {Array<{key: string, handoverMs?: number}>} steps
 * @param {function} [onDone]
 */
export function playSequence(scene, steps, onDone) {
  stopVoice();

  if (isMuted() || !scene || !steps?.length) {
    onDone?.();
    return;
  }

  // Walked with an index rather than recursion so a missing clip in the middle
  // simply skips to the next step instead of aborting the whole sentence.
  const stepAt = (i) => {
    if (i >= steps.length) {
      onDone?.();
      return;
    }
    const { key, handoverMs } = steps[i];
    playKey(scene, key, () => stepAt(i + 1), { handoverMs });
  };

  stepAt(0);
}
