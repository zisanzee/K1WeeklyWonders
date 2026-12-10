// Game.jsx
// Count & Win! (Harvest Challenge) — wires the game into the shared Phaser
// shell.
//
// This REPLACES the original React implementation of the same game. The
// mechanic, the 10-round structure, the harvest sets, the target formats and
// every user-facing string are carried over unchanged; the view is now the
// shared 720x1080 Phaser canvas every other game in the project uses, and the
// page chrome (gates, Home) moved to GamePage.jsx.
//
// TWO DELIBERATE CHANGES, both required by the platform:
//   1. Tap-to-move instead of @dnd-kit drag-and-drop. dnd-kit is DOM-only and a
//      canvas drag is a gesture four-year-olds routinely lose. Tapping an
//      orchard item fills the basket; tapping a basket item takes it back out.
//      Same state machine, larger targets.
//   2. No speechSynthesis. Every spoken sentence is now PRINTED — the farmer's
//      request on the target card, the correction in the toast, the result on
//      the success card. The wording is unchanged. Only the basket COUNT stays
//      audio, because it chains the shared pre-recorded number words.
import { useNavigate } from 'react-router-dom';
import BaseGame from '@/phaser/BaseGame';
import BasePreloadScene from '@/phaser/BasePreloadScene';
import StartScene from '@/games/count-and-win/StartScene';
import GameScene, { BACKGROUND_COLOR } from '@/games/count-and-win/GameScene';
import { ASSET_MANIFEST } from '@/games/count-and-win/assets';
import { NUMBERS_VOICE_MANIFEST } from '@/phaser/common/numbersVoice';
import { logPlaySession } from '@/api/logPlaySession';

export default function Game({ playerName }) {
  const navigate = useNavigate();

  // Factory (not a static array) — BaseGame calls this once per mount, so a
  // fresh set of scene instances is created each time.
  //
  // THE ORDER IS: preload -> START (instruction screen) -> GameScene. The
  // preloader hands over to StartScene so the guide art and the intro narration are
  // already downloaded before it appears, which means the child never sees a
  // half-drawn instruction screen.
  //
  // The manifest is this game's own clips PLUS the ten shared number words, because
  // the basket speaks the running count.
  const buildScenes = () => [
    new BasePreloadScene({
      key: 'PreloadScene',
      assets: [...ASSET_MANIFEST, ...NUMBERS_VOICE_MANIFEST],
      nextSceneKey: 'StartScene',
      loadingEmoji: '\uD83E\uDDFA',
      loadingText: 'Getting the harvest ready...',
      // The meadow painting's own average tones, from sky to grass, so the handover
      // from the loader into the first frame has no visible seam.
      bgColors: [0x9fd8e8, 0xbfe4cd, 0xd9edb0],
      midStop: 0.55,
    }),
    new StartScene(),
    // The scene has no React context, so the player's name is handed over here
    // purely to dress the completion card.
    new GameScene({ playerName }),
  ];

  // Fires once, after round 10 — the scene emits 'countwin-complete' with
  // { stars, totalRounds, peakStreak, mistakes, elapsedSeconds }.
  const handleComplete = (payload, currentPlayerName) => {
    logPlaySession({
      // MUST equal the registry's progressKey ('game1'), or the server rejects
      // the session silently and it never shows up in the teacher panel.
      game: 'game1',
      playerName: currentPlayerName || 'Guest',
      ...payload,
    });
  };

  // The canvas has no React Router, so the scene announces navigation requests
  // on the Phaser game's own event emitter and this turns them into a push.
  const handlePhaserReady = (game) => {
    game.events.on('countwin-home', () => navigate('/'));
  };

  return (
    <BaseGame
      playerName={playerName}
      buildScenes={buildScenes}
      completeEventName="countwin-complete"
      onComplete={handleComplete}
      onPhaserReady={handlePhaserReady}
      // Opaque canvas: the scene paints the whole sky itself, so the platform
      // gradient must not show through at the rounded canvas corners.
      backgroundColor={BACKGROUND_COLOR}
      transparent={false}
    />
  );
}
