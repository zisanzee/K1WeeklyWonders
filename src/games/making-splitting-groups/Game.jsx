// Game.jsx
// Making & Splitting Groups (Captain Nova's Cargo Split) — wires the game into
// the shared Phaser shell.
//
// This REPLACES the original React implementation of the same game. The
// mechanic, the 10-round structure, the cargo set and every user-facing string
// are carried over unchanged; the view is now the shared 720x1080 Phaser canvas
// every other game in the project uses, and the page chrome (gates, Home) moved
// to GamePage.jsx.
//
// TWO DELIBERATE CHANGES, both required by the platform:
//   1. No speechSynthesis. The React version spoke every prompt; TTS is never
//      used in these Phaser games. The same sentences are now printed on the
//      mission card.
//   2. Tap-to-move instead of drag-and-drop with @dnd-kit. dnd-kit is DOM-only,
//      and a canvas drag is a gesture four-year-olds routinely lose. Tapping a
//      piece sends it to the next rocket with room; tapping it again sends it
//      back. Same state machine, larger targets.
import { useNavigate } from 'react-router-dom';
import BaseGame from '@/phaser/BaseGame';
import BasePreloadScene from '@/phaser/BasePreloadScene';
import GameScene, { BACKGROUND_COLOR } from '@/games/making-splitting-groups/GameScene';
import { ASSET_MANIFEST } from '@/games/making-splitting-groups/assets';
import { NUMBERS_VOICE_MANIFEST } from '@/phaser/common/numbersVoice';
import { logPlaySession } from '@/api/logPlaySession';

/**
 * @param {string} playerName
 * @param {(game: import('phaser').Game|null) => void} [onPhaserGame]
 *   Handed the live Phaser.Game once it exists. Only the fire overlay needs this:
 *   it is React, and `game.events` is the only channel from a running scene.
 */
export default function Game({ playerName, onPhaserGame }) {
  const navigate = useNavigate();

  // Factory (not a static array) — BaseGame calls this once per mount, so a
  // fresh set of scene instances is created each time. There is no level
  // select: the preloader goes straight into the one game scene.
  const buildScenes = () => [
    new BasePreloadScene({
      key: 'PreloadScene',
      // The game's own clips PLUS the ten shared number words, because every
      // spoken count chains a colour word onto a number ("four ... red").
      assets: [...ASSET_MANIFEST, ...NUMBERS_VOICE_MANIFEST],
      nextSceneKey: 'GameScene',
      loadingEmoji: '\uD83D\uDE80',
      loadingText: "Fueling Captain Nova's rockets...",
      // The same 3-stop space the game itself paints, so the handover from the
      // loader into the first frame has no visible seam.
      bgColors: [0x0b1130, 0x1b1f52, 0x3a2a6b],
      midStop: 0.5,
    }),
    // The scene has no React context, so the player's name is handed over here
    // purely to dress the completion card.
    new GameScene({ playerName }),
  ];

  // Fires once, after round 10 — the scene emits
  // 'making-splitting-groups-complete' with
  // { stars, totalRounds, peakStreak, mistakes, elapsedSeconds }.
  const handleComplete = (payload, currentPlayerName) => {
    logPlaySession({
      // MUST equal the registry's progressKey, or the server rejects the
      // session silently and it never shows up in the teacher panel.
      game: 'game5',
      playerName: currentPlayerName || 'Guest',
      ...payload,
    });
  };

  // The canvas has no React Router, so the scene announces navigation on the
  // Phaser game's own emitter and this turns it into a push.
  const handlePhaserReady = (game) => {
    game.events.on('making-splitting-groups-home', () => navigate('/'));
    onPhaserGame?.(game);
  };

  return (
    <BaseGame
      playerName={playerName}
      buildScenes={buildScenes}
      completeEventName="making-splitting-groups-complete"
      onComplete={handleComplete}
      onPhaserReady={handlePhaserReady}
      // Opaque canvas: the scene paints the whole night sky itself, so the
      // platform gradient must not show through at the rounded canvas corners.
      backgroundColor={BACKGROUND_COLOR}
      transparent={false}
    />
  );
}
