// Game.jsx
// Which Number? (Ollie's Number Reef) — wires the game into the shared Phaser
// shell.
//
// This replaces the original React implementation of the same game: the
// mechanic, the 15-round structure, the audio clips and the wording are all
// carried over unchanged, but the view is now the shared 720x1080 Phaser
// canvas every other game in the project uses.
import { useNavigate } from 'react-router-dom';
import BaseGame from '@/phaser/BaseGame';
import BasePreloadScene from '@/phaser/BasePreloadScene';
import GameScene, { BACKGROUND_COLOR } from '@/games/which-number/GameScene';
import { ASSET_MANIFEST } from '@/games/which-number/assets';
import { NUMBERS_VOICE_MANIFEST } from '@/phaser/common/numbersVoice';
import { logPlaySession } from '@/api/logPlaySession';

export default function Game({ playerName }) {
  const navigate = useNavigate();

  // Factory (not a static array) — BaseGame calls this once per mount so a
  // fresh set of scene instances is created each time. No level select:
  // PreloadScene goes straight into GameScene.
  //
  // The manifest is the game's own clips PLUS the ten shared number words,
  // because every voice line chains a phrase onto a spoken number.
  const buildScenes = () => [
    new BasePreloadScene({
      key: 'PreloadScene',
      assets: [...ASSET_MANIFEST, ...NUMBERS_VOICE_MANIFEST],
      nextSceneKey: 'GameScene',
      loadingEmoji: '\uD83D\uDC19',
      loadingText: "Getting Ollie's Number Reef ready...",
      // Same 3-stop sea the game itself paints, so the handover from the
      // loader into the first frame has no visible seam.
      bgColors: [0x8fe9e4, 0x2fa8c9, 0x123a6b],
      midStop: 0.55,
    }),
    new GameScene(),
  ];

  // Fires once, after round 15 — the scene emits 'whichnumber-complete' with
  // { stars, totalRounds, peakStreak, mistakes, elapsedSeconds }.
  const handleComplete = (payload, currentPlayerName) => {
    logPlaySession({
      // Must equal the registry's progressKey, or the server rejects the
      // session silently and it never shows up in the teacher panel.
      game: 'game3',
      playerName: currentPlayerName || 'Guest',
      ...payload,
    });
  };

  // The canvas has no React Router, so the scene announces navigation requests
  // on the Phaser game's own event emitter and this turns them into a push.
  const handlePhaserReady = (game) => {
    game.events.on('whichnumber-home', () => navigate('/'));
  };

  return (
    <BaseGame
      playerName={playerName}
      buildScenes={buildScenes}
      completeEventName="whichnumber-complete"
      onComplete={handleComplete}
      onPhaserReady={handlePhaserReady}
      // Opaque canvas: the scene paints the whole sea itself, so the platform
      // gradient must not show through at the rounded canvas corners.
      backgroundColor={BACKGROUND_COLOR}
      transparent={false}
    />
  );
}
