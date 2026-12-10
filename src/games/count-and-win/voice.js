// voice.js
// Count & Win! — the spoken prompt and the spoken basket count.
//
// The React version spoke every sentence with speechSynthesis. TTS is never used
// in these Phaser games, so every sentence is pre-recorded and played as a CHAIN:
//
//   prompt   "Farmer Finn needs" -> the number word -> the item
//   count    the number word alone, as each piece lands
//
// WHY THE CHAIN IS A QUEUE AND NOT CALLBACKS
// ------------------------------------------
// The clip's own 'complete' event pops the next one. That keeps a sentence in the
// right order without recursion, and — the part that matters mid-round — stop()
// cancels a HALF-SPOKEN sentence cleanly. A child who answers, checks, or taps Home
// while the farmer is still talking must not be left with his voice running over
// the next round.
//
// WHY THIS DOES NOT USE playNumberVoice() FROM THE SHARED MODULE
// -------------------------------------------------------------
// That helper is fire-and-forget and tracks its handle in a single window global,
// so it cannot stop a clip on scene shutdown. A Phaser SoundManager is per-Game,
// not per-Scene, so a clip started here would outlive this scene and keep talking
// over the Home page. This player owns its handle.
import { NUMBER_WORDS, promptClips } from '@/games/count-and-win/levels';
import { VOICE } from '@/games/count-and-win/tuning';

// numbersVoice keys its clips `voice-one` .. `voice-ten`; NUMBER_WORDS[0] is
// 'zero', which has no clip, so only 1..10 ever resolves to a key.
function numberKey(value) {
  const word = NUMBER_WORDS[value];
  return word && value >= 1 ? `voice-${word}` : null;
}

/**
 * Build a speaker bound to one scene.
 *
 * @param {Phaser.Scene} scene
 * @returns {{
 *   speakPrompt: (round: object) => void,
 *   speakCount: (value: number) => void,
 *   stop: () => void,
 * }}
 */
export function createCountVoice(scene, { onSpeakingChange } = {}) {
  // The queue holds { key, volume } entries. `current` is the Sound actually
  // playing, tracked so stop() can destroy it rather than leaving it orphaned in
  // the SoundManager (which is per-Game, so it would outlive the scene).
  let queue = [];
  let current = null;

  // WHETHER ANYTHING IS SPEAKING RIGHT NOW, reported to the scene so it can run the
  // "talking" highlight behind the farmer. It is EDGE-TRIGGERED — `onSpeakingChange`
  // only fires when the answer actually changes — because the scene drives a looping
  // tween from it: calling a start/stop on every clip in a three-clip sentence would
  // restart the animation twice per prompt and make it stutter.
  let speaking = false;

  function setSpeaking(next) {
    if (speaking === next) return;
    speaking = next;
    onSpeakingChange?.(next);
  }

  const has = (key) => !!key && scene.cache.audio.exists(key);

  function playNext() {
    if (current || queue.length === 0) {
      // The queue is empty AND nothing is playing: the sentence is over.
      if (!current) setSpeaking(false);
      return;
    }

    const next = queue.shift();

    // A missing clip must not stall the sentence — skip it and carry on, so a round
    // whose item clip has not been recorded yet still says "... needs three"
    // instead of stopping dead or going silent at the first gap.
    if (!has(next.key)) {
      playNext();
      return;
    }

    const sound = scene.sound.add(next.key, { volume: next.volume });
    current = sound;
    // Marked speaking only once a real clip is playing, so a sentence built entirely
    // from missing clips never lights the highlight up at all.
    setSpeaking(true);

    sound.once('complete', () => {
      sound.destroy();
      if (current === sound) current = null;
      playNext();
    });

    sound.play();
  }

  function stop() {
    queue = [];
    if (current) {
      current.stop();
      current.destroy();
      current = null;
    }
    // Even when nothing was playing, this is the correct resting state.
    setSpeaking(false);
  }

  function speak(clips) {
    stop();
    queue = clips;
    playNext();
  }

  return {
    /**
     * Speaks the round's question, in order: phrase, number, item.
     *
     * Re-speaks on every round, and is deliberately re-called when the child asks
     * for it again (see GameScene). Because it stops the previous sentence first, a
     * fast tap cannot stack two prompts on top of each other.
     */
    speakPrompt(round) {
      speak(promptClips(round).map((key) => ({ key, volume: VOICE.prompt })));
    },

    /**
     * Says the basket's count. Fired as each piece lands, so the child HEARS the
     * number they are building — this is the counting scaffold, and it briefly
     * interrupts the prompt rather than queueing behind it.
     */
    speakCount(value) {
      const key = numberKey(value);
      if (!key) return;
      speak([{ key, volume: VOICE.count }]);
    },

    stop,
  };
}
