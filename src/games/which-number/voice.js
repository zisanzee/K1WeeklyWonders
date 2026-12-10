// voice.js
// Which Number? — the spoken lines, as pre-recorded clips only.
//
// The React version had already replaced speechSynthesis with chained mp3s
// (prompt phrase → number word, then the answer sentence), because OS voices
// were unreliable on school tablets. That behaviour is preserved exactly here,
// re-implemented on Phaser's sound manager so it shares the game's mute state
// and is torn down with the scene.
//
// The clips play as a QUEUE rather than a chain of callbacks: every clip's
// 'complete' event pops the next one. That keeps a sentence in the right order
// without recursion, and means stop() cancels a half-spoken sentence cleanly
// (which matters every time the child answers mid-prompt).
import { NUMBER_WORDS } from '@/games/which-number/levels';
import { VOICE } from '@/games/which-number/tuning';

// numbersVoice keys its clips `voice-one` .. `voice-ten`; NUMBER_WORDS[0] is
// 'zero', which has no clip, so only 1..10 ever resolves to a key.
function numberKey(value) {
  const word = NUMBER_WORDS[value];
  return word && value >= 1 ? `voice-${word}` : null;
}

/**
 * Build a voice player bound to one scene.
 *
 * @param {Phaser.Scene} scene
 * @param {object} [handlers]
 * @param {() => void} [handlers.onSpeakingChange]
 *   Called with `true` when a line starts and `false` when the queue drains,
 *   is cancelled, or a clip fails. The scene uses it to light up the speaker
 *   while anything is being said — note it covers EVERY line (prompt, result,
 *   wrong, completion), not just the prompt, because "is Ollie talking" is the
 *   question the highlight is answering.
 * @returns {{
 *   speakPrompt: (round: object) => void,
 *   speakResult: (round: object) => void,
 *   speakWrong: () => void,
 *   speakCompletion: () => void,
 *   isSpeaking: () => boolean,
 *   stop: () => void,
 *   destroy: () => void,
 * }}
 */
export function createVoicePlayer(scene, { onSpeakingChange } = {}) {
  // The queue holds { key, volume } entries. `current` is the Sound actually
  // playing, tracked so stop() can destroy it rather than leaving it orphaned
  // in the SoundManager (which is per-Game, so it would outlive the scene).
  let queue = [];
  let current = null;

  const has = (key) => !!key && scene.cache.audio.exists(key);

  // Speaking state is DERIVED from `current`, and republished only on change so
  // the scene gets one event per transition rather than one per clip.
  let speaking = false;
  function publish(next) {
    if (next === speaking) return;
    speaking = next;
    onSpeakingChange?.(next);
  }

  function playNext() {
    if (current || queue.length === 0) {
      // Nothing left to play — the line is finished.
      if (!current && queue.length === 0) publish(false);
      return;
    }

    const next = queue.shift();
    if (!has(next.key)) {
      // A missing clip must not stall the sentence — skip it and carry on, so a
      // failed download degrades to a shorter sentence, not silence forever.
      playNext();
      return;
    }

    const sound = scene.sound.add(next.key, { volume: next.volume });
    current = sound;
    publish(true);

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
    publish(false);
  }

  function speak(clips) {
    stop();
    queue = clips.filter((c) => has(c.key));
    playNext();
  }

  return {
    // "What number comes right before seven?" → phrase clip, then the word.
    speakPrompt(round) {
      const wordKey = numberKey(round.reference);
      speak([
        {
          key: round.type === 'before' ? 'whatNumberBefore' : 'whatNumberAfter',
          volume: VOICE.prompt,
        },
        { key: wordKey, volume: VOICE.prompt },
      ]);
    },

    // JUST THE ANSWER'S NUMBER WORD.
    //
    // This used to chain "eight → comes right after → seven", which restated the
    // whole question as a sentence. Confirming the answer is the point, so only
    // the correct number is spoken. The `comesRightBefore` / `comesRightAfter`
    // clips are still preloaded (they are tiny) in case a fuller sentence is
    // wanted here again.
    speakResult(round) {
      speak([{ key: numberKey(round.correct), volume: VOICE.result }]);
    },

    speakWrong() {
      speak([{ key: 'notQuite', volume: VOICE.wrong }]);
    },

    speakCompletion() {
      speak([{ key: 'completion', volume: VOICE.completion }]);
    },

    isSpeaking: () => speaking,

    stop,

    // Called from the scene's shutdown so a sentence cannot keep talking after
    // the player has tapped Home.
    destroy: stop,
  };
}
