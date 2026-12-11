// voice.js
// Comparing Quantities — the only spoken lines, as pre-recorded clips.
//
// WHAT IS SPOKEN, AND WHY ONLY THAT
// ---------------------------------
// Every question in this game used to be spoken by speechSynthesis. TTS is never
// used in these Phaser games, and no recorded clips exist for sentences like
// "Which basket has fewer sandwiches?" — so all of them are PRINTED instead
// (see the prompt bubble and the success card in GameScene.js). What is left is
// the one thing the shared number-word bank can say: the ANSWER to a numeral
// round, chained as
//
//   "eight"  ->  "five"
//
// which is exactly "8 is bigger than 5" said with two clips. A child who cannot
// yet read the sentence still HEARS the two amounts they just compared.
//
// The clips are played as a QUEUE, not as callbacks: each clip's own 'complete'
// event pops the next one. That keeps the pair in order without recursion and —
// the part that matters mid-round — stop() cancels a half-spoken pair cleanly
// when the child answers again or taps Home.
//
// A Phaser SoundManager is per-Game, not per-Scene, so a clip started here would
// outlive this scene and keep talking over the Home page. This player owns its
// handle and the scene destroys it on shutdown.
import {
  NUMBER_WORDS,
  resultCounts,
  isNumeralRound,
  promptVoiceKey,
} from '@/games/comparing-quantities/levels';
import { VOICE } from '@/games/comparing-quantities/tuning';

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
 * @param {{ onSpeakingChange?: (speaking: boolean) => void }} [opts]
 *   `onSpeakingChange` fires true when the queue starts and false when it drains,
 *   INCLUDING when it is interrupted by stop(). That is what drives the speaking
 *   highlight behind Teddy, so it must never be left stuck on true.
 * @returns {{
 *   speakPrompt: (round: object) => void,
 *   speakResult: (round: object) => void,
 *   isSpeaking: () => boolean,
 *   stop: () => void,
 *   destroy: () => void,
 * }}
 */
export function createCompareVoice(scene, { onSpeakingChange } = {}) {
  let queue = [];
  let current = null;
  let speaking = false;

  const has = (key) => !!key && scene.cache.audio.exists(key);

  // ONE place that publishes the flag, so it cannot drift out of sync with the
  // queue. Every transition goes through here.
  function publish(next) {
    if (speaking === next) return;
    speaking = next;
    onSpeakingChange?.(next);
  }

  function playNext() {
    if (current) return;
    if (queue.length === 0) {
      // The queue is empty and nothing is playing: the sentence is over.
      publish(false);
      return;
    }

    const next = queue.shift();

    // A missing clip must not stall the pair — skip it and carry on, so a failed
    // download degrades to a shorter sentence rather than to silence forever.
    if (!has(next.key)) {
      playNext();
      return;
    }

    const sound = scene.sound.add(next.key, { volume: next.volume });
    current = sound;

    sound.once('complete', () => {
      sound.destroy();
      if (current === sound) current = null;
      playNext();
    });

    // PLAY FIRST, THEN PUBLISH — and only if the play actually started.
    //
    // Publishing before the call meant a clip the browser refused to autoplay
    // reported "speaking" and never reported the end, because no 'complete' event
    // ever fires for a sound that never began: the highlight would pulse forever.
    // `play()` returns false exactly in that case.
    const started = sound.play();
    if (started === false) {
      sound.destroy();
      if (current === sound) current = null;
      // Try the next clip if there is one, otherwise fall through to publish(false)
      // via the empty-queue branch.
      playNext();
      return;
    }
    publish(true);
  }

  function stop() {
    queue = [];
    if (current) {
      current.stop();
      current.destroy();
      current = null;
    }
    publish(false);
  }

  function speak(clips) {
    stop();
    queue = clips.filter((c) => has(c.key));
    // If every clip is missing there is nothing to play, so stay silent rather
    // than entering a "speaking" state that nothing will ever end.
    if (queue.length === 0) return;
    playNext();
  }

  return {
    /**
     * Says this round's QUESTION, e.g. "which basket has more?".
     *
     * The clip is the question, not the item, so the printed bubble still carries
     * the noun the child is counting. Called on every new round, and again when
     * the child taps Teddy.
     */
    speakPrompt(round) {
      const key = promptVoiceKey(round);
      if (!key) {
        stop();
        return;
      }
      speak([{ key, volume: VOICE.prompt }]);
    },

    /**
     * Says the two amounts a numeral round compared, in the order the sentence
     * reads ("8, 5" for bigger; "5, 8" for smaller).
     *
     * Does NOTHING on an object round: there is no recorded clip for "more
     * apples", and inventing a half-sentence would be worse than the printed
     * card the child is already looking at.
     */
    speakResult(round) {
      if (!isNumeralRound(round)) {
        stop();
        return;
      }
      const [first, second] = resultCounts(round);
      speak([
        { key: numberKey(first), volume: VOICE.result },
        { key: numberKey(second), volume: VOICE.result },
      ]);
    },

    isSpeaking: () => speaking,

    stop,

    // Called from the scene's shutdown so a pair cannot keep talking after the
    // player has tapped Home.
    destroy: stop,
  };
}
