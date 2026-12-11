// Game.jsx
// Comparing Quantities (Teddy's Picnic Adventure) — wires the game into the
// shared Phaser shell.
//
// This REPLACES the original React implementation of the same game. The
// mechanic, the 12-round two-half structure, the difficulty ramp, the basket
// generation and every user-facing string are carried over unchanged; the view
// is now the shared 720x1080 Phaser canvas every other game in the project uses,
// and the page chrome (gates, Home) moved to GamePage.jsx.
//
// ONE DELIBERATE CHANGE, required by the platform: no speechSynthesis. The
// React version spoke each question. TTS is unreliable on school tablets and no
// recorded sentence clips exist, so every former sentence is now PRINTED in the
// same wording (prompt bubble, success card, completion card). Only a numeral
// round's answer stays audio, because it chains the shared number words.
import { useNavigate } from 'react-router-dom';
import BaseGame from '@/phaser/BaseGame';
import BasePreloadScene from '@/phaser/BasePreloadScene';
import GameScene, { BACKGROUND_COLOR } from '@/games/comparing-quantities/GameScene';
import StartScene from '@/games/comparing-quantities/StartScene';
import { ASSET_MANIFEST } from '@/games/comparing-quantities/assets';
import { NUMBERS_VOICE_MANIFEST } from '@/phaser/common/numbersVoice';
import { logPlaySession } from '@/api/logPlaySession';

export default function Game({ playerName }) {
  const navigate = useNavigate();

  // Factory (not a static array) — BaseGame calls this once per mount, so a
  // fresh set of scene instances is created each time.
  //
  // THE ORDER IS: preload -> START (instruction screen) -> GameScene. The
  // preloader hands over to StartScene so the guide art and the intro narration
  // are already downloaded before it appears — the child never sees a half-drawn
  // instruction screen, and the music can start on arrival without stalling.
  //
  // The manifest is this game's own clips PLUS the ten shared number words,
  // because a numeral round's result is spoken as two chained numbers.
  const buildScenes = () => [
    new BasePreloadScene({
      key: 'PreloadScene',
      assets: [...ASSET_MANIFEST, ...NUMBERS_VOICE_MANIFEST],
      nextSceneKey: 'StartScene',
      loadingEmoji: '\uD83E\uDDFA',
      loadingText: "Packing Teddy's picnic...",
      // The BACKGROUND ARTWORK's own vertical gradient, sampled down its centre
      // line: sky blue at the top, pale cyan at 55%, grass green below, so the
      // handover from the loader into the first painted frame has no seam.
      bgColors: [0x32b1fe, 0xc8f2fd, 0xa8dd2c],
      midStop: 0.55,
    }),
    new StartScene(),
    new GameScene(),
  ];

  // Fires once, after round 12 — the scene emits 'compareqty-complete' with
  // { stars, totalRounds, peakStreak, mistakes, elapsedSeconds }.
  const handleComplete = (payload, currentPlayerName) => {
    logPlaySession({
      // MUST equal the registry's progressKey ('game2'), or the server rejects
      // the session silently and it never shows up in the teacher panel.
      game: 'game2',
      playerName: currentPlayerName || 'Guest',
      ...payload,
    });
  };

  // The canvas has no React Router, so the scene announces navigation requests
  // on the Phaser game's own event emitter and this turns them into a push.
  const handlePhaserReady = (game) => {
    game.events.on('compareqty-home', () => navigate('/'));
  };

  return (
    <BaseGame
      playerName={playerName}
      buildScenes={buildScenes}
      completeEventName="compareqty-complete"
      onComplete={handleComplete}
      onPhaserReady={handlePhaserReady}
      // Opaque canvas: the scene paints the whole sky itself, so the platform
      // gradient must not show through at the rounded canvas corners.
      backgroundColor={BACKGROUND_COLOR}
      transparent={false}
    />
  );
}
