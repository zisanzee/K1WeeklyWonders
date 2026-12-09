import { memo, useEffect, useMemo, useState, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import { Helmet } from "react-helmet-async";
import { cn } from "@/ui/cn";
import NameGate from "@/auth/NameGate";
import NextGameTimer from "@/pages/NextGameTimer";
import { usePlayerStore } from "@/auth/playerStore";
import {
  PUBLISHED_GAMES,
  useGameAccessStore,
  useGameLists,
  useNextScheduledGame,
  isGameUnlockedNow,
} from "@/games/gameAccess";
import { prefetchUnlockedGames } from "@/games/registry";
import { gameTrophyPoints } from "@/games/trophyPoints";
import { fetchSummary, fetchLeaderboard } from "@/api/logPlaySession";
import { confirmDialog } from "@/ui/confirmDialog";
import BrandLoader from "@/ui/BrandLoader";
import GameIcon from "@/ui/GameIcon";
import WeeklyGoals from "@/pages/WeeklyGoals";
import { LOGO_URL } from "@/ui/brand";
import PublicLanding from "@/pages/PublicLanding";
import FeedbackButton from "@/ui/FeedbackButton";
import { GRANTED_TEACHER_NAME } from "@/pages/4yearsoflove/config";
import {
  useInstallOffer,
  useLowPower,
  getBuildId,
  getBuildVersion,
  installDiagnostics,
} from "@/pwa/pwa";
import ContactStrip from "@/ui/ContactStrip";
import WinterSnow from "@/ui/WinterSnow";

// ---------------------------------------------------------------------------
// Build stamp
// ---------------------------------------------------------------------------
// Small, low-contrast build id at the very end of the page. Two reasons it
// exists: a teacher can read it out when reporting a problem, and it is the same
// value the update probe compares against /version.json.
//
// Shows the READABLE version (e.g. `v. 4.500`), which increments automatically
// on every deploy — see versionFromCommits in vite.config.js. The precise build
// id (`d69939e-20261209T080309`) stays in the `title`, so a developer can still
// get the exact deploy from the same element without cluttering the page.
//
// Renders NOTHING when there is no version — the dev/test case, where Vite does
// not inject one — so the footer never shows an empty label.
//
// Deliberately a separate memo'd component so the rest of this very large page
// does not re-render for it, and so the values are read once.
const VersionStamp = memo(function VersionStamp() {
  const version = getBuildVersion();
  const buildId = getBuildId();
  // Prefer the readable version; fall back to the id if that is all we have.
  const label = version || buildId;
  if (!label) return null;
  return (
    <p
      className="mt-2 text-[10px] sm:text-[11px] font-semibold tracking-wide"
      style={{ color: TEXT_SOFT, opacity: 0.6 }}
      // Long-press (Android) / hover reveals the exact build plus every install
      // signal the browser reports, so "why does it show instructions instead of
      // one-tap install?" can be answered from the device itself.
      title={buildId ? `Build ${buildId}` : undefined}
      data-install-diagnostics={installDiagnostics()}
    >
      v. {label}
    </p>
  );
});

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------
const FONT = "'Fredoka', system-ui, sans-serif";

// "Winter night" — a deep midnight-blue sky thawing into glacier blue, with
// soft northern-lights glows (teal, aurora green, violet) in the corners. Still
// bright enough that the page never reads as dark mode, but deep enough that
// the light text keeps its contrast; the lower stops are deliberately held at
// a mid-tone blue rather than pale ice for exactly that reason. Layers are
// sized 100% 100% no-repeat so they stretch the full page height once — no
// tiling seams however long the page grows.
const PAGE_BACKGROUND_LAYERS = [
  // A deep, cool vignette at each corner: this is what stops the base gradient
  // reading as a flat wash and gives the whole page the recessed feel of a
  // night sky behind snow. Painted first so the glows below sit inside it.
  "radial-gradient(120% 90% at 50% 0%, rgba(4,12,38,0.55) 0%, rgba(4,12,38,0) 62%)",
  "radial-gradient(48% 40% at 12% 6%, rgba(94,234,212,0.34) 0%, transparent 66%)",
  "radial-gradient(44% 36% at 90% 12%, rgba(167,139,250,0.45) 0%, transparent 66%)",
  "radial-gradient(46% 38% at 14% 50%, rgba(56,189,248,0.42) 0%, transparent 68%)",
  "radial-gradient(42% 34% at 90% 58%, rgba(52,211,153,0.26) 0%, transparent 68%)",
  "radial-gradient(46% 38% at 12% 88%, rgba(186,230,253,0.3) 0%, transparent 68%)",
  "radial-gradient(42% 34% at 88% 96%, rgba(196,181,253,0.34) 0%, transparent 68%)",
];
const PAGE_BASE_GRADIENT =
  "linear-gradient(160deg, #0b1a45 0%, #123a8a 24%, #1a5fb4 46%, #2b6fb8 66%, #3479b9 84%, #3b82b8 100%)";

const PAGE_BACKGROUND_IMAGE = [...PAGE_BACKGROUND_LAYERS, PAGE_BASE_GRADIENT].join(", ");
const PAGE_BACKGROUND_REPEAT =
  PAGE_BACKGROUND_LAYERS.map(() => "no-repeat").join(", ") + ", no-repeat";
const PAGE_BACKGROUND_SIZE =
  PAGE_BACKGROUND_LAYERS.map(() => "100% 100%").join(", ") + ", 100% 100%";

// Small library of cheap, transform-only keyframes for ambient background
// motion. CSS animations (rather than JS-driven Framer Motion loops) so
// the browser can run them off the main thread — important on older
// phones where the JS thread is already busy during scroll.
const DECOR_KEYFRAMES = `
@keyframes bh-drift-a { 0%,100% { transform: translate(0,0); } 50% { transform: translate(24px,-18px); } }
@keyframes bh-drift-b { 0%,100% { transform: translate(0,0); } 50% { transform: translate(-24px,20px); } }
@keyframes bh-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
@keyframes bh-spin-bob { 0% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(8px) rotate(180deg); } 100% { transform: translateY(0) rotate(360deg); } }
@keyframes bh-spin-bob-rev { 0% { transform: translateY(0) rotate(360deg); } 50% { transform: translateY(-8px) rotate(180deg); } 100% { transform: translateY(0) rotate(0deg); } }
@keyframes bh-twinkle-bob { 0%,100% { transform: translateY(0); opacity: .4; } 50% { transform: translateY(-9px); opacity: 1; } }
@keyframes bh-sway { 0%,100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-13px) rotate(3deg); } }
@keyframes bh-rock { 0%,100% { transform: rotate(-6deg) translateY(0); } 50% { transform: rotate(6deg) translateY(-6px); } }
@keyframes bh-spin-slow { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes bh-shine { 0% { transform: translateX(-20%); opacity: 0; } 15% { opacity: .9; } 55% { transform: translateX(220%); opacity: 0; } 100% { transform: translateX(220%); opacity: 0; } }
@keyframes bh-sparkle { 0% { transform: scale(0) rotate(0deg); opacity: 0; } 18% { transform: scale(1) rotate(90deg); opacity: 1; } 38% { transform: scale(.4) rotate(180deg); opacity: .6; } 58% { transform: scale(1) rotate(270deg); opacity: 1; } 100% { transform: scale(0) rotate(360deg); opacity: 0; } }
@keyframes bh-card-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes bh-title-tilt { 0%,100% { transform: rotate(-6deg) scale(1); } 50% { transform: rotate(8deg) scale(1.1); } }
@keyframes bh-crown-sway { 0%,100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-3px) rotate(4deg); } }
@keyframes bh-aurora-a { 0%,100% { transform: translate3d(-6%,0,0) scale(1,1); opacity: .5; } 50% { transform: translate3d(8%,3%,0) scale(1.18,1.25); opacity: .95; } }
@keyframes bh-aurora-b { 0%,100% { transform: translate3d(7%,2%,0) scale(1.1,1.2); opacity: .85; } 50% { transform: translate3d(-8%,-2%,0) scale(1,1); opacity: .45; } }
@keyframes bh-logo-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes bh-dice { 0%,100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
@keyframes bh-heartbeat { 0%,100% { transform: scale(1); } 50% { transform: scale(1.12); } }
`;

// Glossy 3D card colors lifted straight from the logo's lettering and
// icons (green "ez", blue "wonders.com" bar, purple controller, pink/
// magenta "wonders", gold stars & numbers, cyan letters, orange dots,
// indigo sky, coral accent) so every card reads as part of one badge.
const CARD_GRADIENTS = [
  "linear-gradient(145deg, #6ee7b7 0%, #34d399 45%, #0d9488 100%)",
  "linear-gradient(145deg, #7dd3fc 0%, #38bdf8 45%, #2563eb 100%)",
  "linear-gradient(145deg, #c4b5fd 0%, #a78bfa 45%, #7c3aed 100%)",
  "linear-gradient(145deg, #f9a8d4 0%, #f472b6 45%, #db2777 100%)",
  "linear-gradient(145deg, #fde68a 0%, #fbbf24 45%, #f59e0b 100%)",
  "linear-gradient(145deg, #a5f3fc 0%, #22d3ee 45%, #0e7490 100%)",
  "linear-gradient(145deg, #d8b4fe 0%, #c084fc 45%, #9333ea 100%)",
  "linear-gradient(145deg, #a5b4fc 0%, #818cf8 45%, #4f46e5 100%)",
  "linear-gradient(145deg, #fda4af 0%, #fb7185 45%, #e11d48 100%)",
];

const LOCKED_GRADIENT = "linear-gradient(145deg, #97a8d4 0%, #6f7fc4 45%, #333e7a 100%)";

// Winter palette. TEXT_SOFT/MUTED were indigo in the old "aurora dusk" theme;
// they are icy blue here so they belong to the same family as the background
// glows. Both stay light enough to hold contrast on the mid-blue lower half of
// the page, where the base gradient is lightest.
const TEXT_DARK = "#f8fafc";
const TEXT_SOFT = "#d6e8f8";
const TEXT_MUTED = "#a8c6e0";

// Frosted glass shared by the non-card chrome (hero, timer card, loading
// state, footer). A faint white veil with a whisper of glacier blue, so every
// panel reads as iced glass over the winter scene rather than plain smoke.
//
// The second layer is a rim-light: a soft highlight pooling at the top centre
// and falling off downward, which is what makes a flat frosted panel look like
// a lit sheet of ice. Because it is baked into the shared token, every panel
// picks it up at once and they stay consistent.
const PANEL_BACKGROUND =
  "radial-gradient(140% 90% at 50% 0%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.04) 42%, rgba(255,255,255,0) 68%), linear-gradient(165deg, rgba(226,244,255,0.16) 0%, rgba(186,230,253,0.07) 100%)";

// The one frosted-glass style every panel shares. A module-level constant so the
// style object is created once (not rebuilt on each render of the page), and so
// the vendor-prefixed property is spelled correctly in exactly one place — it
// was previously written `WebkitbackdropFilter` (lower-case b) in five spots,
// which Safari/iOS silently ignored, so those panels had no frosting there.
const GLASS_STYLE = {
  background: PANEL_BACKGROUND,
  backdropFilter: "blur(10px)",
  WebkitBackdropFilter: "blur(10px)",
};

// Winter artwork behind the Weekly Champions card only. Its sky is transparent
// (alpha 0), so the page's dark winter background shows through untouched and
// the light champion text keeps its contrast — the trees, snow banks and
// cottage are the only opaque parts.
//
// f_auto,q_auto,w_900 is a Cloudinary derivative. The card is max-w-2xl
// (672px) and only the bottom band of this image is ever clearly visible —
// the sky above it is transparent and the middle is covered by the podium and
// text — so 900px wide still covers a 2x display at that size while cutting
// the payload from ~146KB to ~65KB on a school connection. A CSS background
// cannot be lazy-loaded, so this is the only lever on its cost.
const CHAMPIONS_ARTWORK =
  "https://res.cloudinary.com/hijmipga/image/upload/f_auto,q_auto,w_900/v1794590030/wintertheme_o67nyj.png";

// Warm fairy-light garland drawn behind each game card's content. Sits on a
// fully transparent canvas (alpha 0 everywhere except the bulbs and string), so
// it layers over a card gradient without a background box, and a drop-shadow
// glow can trace the lights themselves rather than a rectangle.
//
// w_600 is the source width; the card never renders wider than ~420px, so this
// already covers 2x. f_auto/q_auto lets Cloudinary serve WebP/AVIF where it can.
const GAME_CARD_LIGHTS =
  "https://res.cloudinary.com/hijmipga/image/upload/f_auto,q_auto,w_600/v1794640978/Warm_Golden_Lights_on_Black_1_1_jgpmml.png";

const MotionLink = motion.create(Link);

// ---------------------------------------------------------------------------
// Time-based greeting
// ---------------------------------------------------------------------------
function timeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function useTimeGreeting() {
  const [greeting, setGreeting] = useState(timeGreeting);

  useEffect(() => {
    const refresh = () => setGreeting(timeGreeting());
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };

    // A long-open tab never re-renders on its own, so without this the
    // greeting sticks to the time-of-day period it was first shown in.
    const id = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    // pageshow also fires on back-forward cache restores, where React state
    // is brought back without a fresh render.
    window.addEventListener("pageshow", refresh);

    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  return greeting;
}

// ---------------------------------------------------------------------------
// Vector icon library — replaces every emoji with a consistent SVG glyph.
// Filled icons use `currentColor`; outline icons use stroke.
// ---------------------------------------------------------------------------

function Icon({ name, size = "1em", className, style, strokeWidth = 2 }) {
  const base = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    className,
    style,
    "aria-hidden": true,
    focusable: false,
  };
  const filled = { ...base, fill: "currentColor" };
  const stroked = {
    ...base,
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };

  switch (name) {
    case "sparkle":
      return (
        <svg {...filled}>
          <path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2z" />
        </svg>
      );
    case "heart":
      return (
        <svg {...filled}>
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
      );
    case "star":
      return (
        <svg {...filled}>
          <path d="M12 2l2.9 6.3 6.9.6-5.2 4.5 1.5 6.8L12 16.9 5.9 20.2l1.5-6.8L2.2 8.9l6.9-.6L12 2z" />
        </svg>
      );
    case "trophy":
      return (
        <svg {...filled}>
          <path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z" />
        </svg>
      );
    case "crown":
      return (
        <svg {...filled}>
          <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3H5v2h14v-2z" />
        </svg>
      );
    case "medal":
      return (
        <svg {...filled}>
          <path d="M12 2a7 7 0 0 0-7 7c0 2.4 1.2 4.5 3 5.7V22l4-2 4 2v-7.3c1.8-1.2 3-3.3 3-5.7a7 7 0 0 0-7-7zm0 2a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5zm-1 3.6l-1.4 1.4.3 2-2.1-1.1-2.1 1.1.3-2-1.4-1.4 2-.3.9-1.8.9 1.8 2 .3z" />
        </svg>
      );
    case "lock":
      return (
        <svg {...filled}>
          <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z" />
        </svg>
      );
    case "unlock":
      return (
        <svg {...stroked}>
          <rect x="4" y="10" width="16" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0" />
        </svg>
      );
    case "fire":
      return (
        <svg {...filled}>
          <path d="M13.5 2c0 3-2.5 4.5-2.5 7.5 0 2 1 3.5 3 3.5 1.5 0 2.5-1 2.5-2.5 0-1-1-1.5-1.5-2.5 1.5.5 4 1.5 4 5.5 0 3.5-2.8 6.5-6.5 6.5S6 17 6 13.5C6 8.5 10 6 13.5 2z" />
        </svg>
      );
    case "gamepad":
      return (
        <svg {...filled}>
          <path d="M21.58 16.09l-1.09-7.66A3.996 3.996 0 0 0 16.53 5H7.47C5.48 5 3.79 6.46 3.51 8.43l-1.09 7.66C2.2 17.63 3.39 19 4.94 19c.68 0 1.32-.27 1.8-.75L9 16h6l2.25 2.25c.48.48 1.13.75 1.8.75 1.56 0 2.75-1.37 2.53-2.91zM11 11H9v2H8v-2H6v-1h2V8h1v2h2v1zm4-1c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm2 3c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z" />
        </svg>
      );
    case "play":
      return (
        <svg {...filled}>
          <path d="M8 5v14l11-7z" />
        </svg>
      );
    case "arrowRight":
      return (
        <svg {...stroked}>
          <path d="M4 12h14m-6-6 6 6-6 6" />
        </svg>
      );
    case "switch":
      return (
        <svg {...filled}>
          <path d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 8 8h-2a6 6 0 1 1-6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z" />
        </svg>
      );
    case "dice":
      return (
        <svg {...filled}>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <circle cx="8.5" cy="8.5" r="1.5" fill="#fff" />
          <circle cx="15.5" cy="8.5" r="1.5" fill="#fff" />
          <circle cx="12" cy="12" r="1.5" fill="#fff" />
          <circle cx="8.5" cy="15.5" r="1.5" fill="#fff" />
          <circle cx="15.5" cy="15.5" r="1.5" fill="#fff" />
        </svg>
      );
    case "puzzle":
      return (
        <svg {...filled}>
          <path d="M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5C13 2.12 11.88 1 10.5 1S8 2.12 8 3.5V5H4c-1.1 0-1.99.9-1.99 2v3.8H3.5c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-1.5c0-1.49 1.21-2.7 2.7-2.7s2.7 1.21 2.7 2.7V22H17c1.1 0 2-.9 2-2v-4h1.5c1.38 0 2.5-1.12 2.5-2.5S21.88 11 20.5 11z" />
        </svg>
      );
    case "cloud":
      return (
        <svg {...filled}>
          <path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z" />
        </svg>
      );
    case "balloon":
      return (
        <svg {...stroked}>
          <path d="M12 3c3.3 0 6 2.9 6 6 0 3.5-2.6 6-6 6s-6-2.5-6-6c0-3.1 2.7-6 6-6z" />
          <path d="M12 15v5M9.5 22h5" />
        </svg>
      );
    case "sad":
      return (
        <svg {...filled}>
          <circle cx="12" cy="12" r="10" />
          <circle cx="8.5" cy="9.5" r="1.3" fill="#fff" />
          <circle cx="15.5" cy="9.5" r="1.3" fill="#fff" />
          <path d="M8 17c1.5-2 6.5-2 8 0" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "rocket":
      return (
        <svg {...filled}>
          <path d="M12 2c3 2.2 5 5.5 5 9.5l-2.2 2.2-.8-1.6-1 3.4 2 2.2V22l-3-2.6L9 22v-4.3l2-2.2-1-3.4-.8 1.6L7 11.5c0-4 2-7.3 5-9.5zm-1.5 9.5l1.5 1 1.5-1-1-3-1-1-1 1-1 3z" />
        </svg>
      );
    case "target":
      return (
        <svg {...stroked}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "book":
      return (
        <svg {...filled}>
          <path d="M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zM19 17.1c-1.6-.4-3.2-.6-5-.6v-10c1.8 0 3.4.2 5 .6v10z" />
        </svg>
      );
    case "abacus":
      return (
        <svg {...stroked}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 7h8M8 12h8M8 17h8" />
          <circle cx="11" cy="7" r="1" fill="currentColor" stroke="none" />
          <circle cx="14" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="11" cy="17" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "palette":
      return (
        <svg {...filled}>
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.2 0-.8.7-1.4 1.5-1.4H18c2.2 0 4-1.8 4-4 0-5.5-4.5-10-10-10zm-5.5 9c-.8 0-1.5-.7-1.5-1.5S5.7 8 6.5 8s1.5.7 1.5 1.5S7.3 11 6.5 11zm3-4C8.7 7 8 6.3 8 5.5S8.7 4 9.5 4s1.5.7 1.5 1.5S10.3 7 9.5 7zm5 0c-.8 0-1.5-.7-1.5-1.5S13.7 4 14.5 4s1.5.7 1.5 1.5S15.3 7 14.5 7zm3 4c-.8 0-1.5-.7-1.5-1.5S16.7 8 17.5 8s1.5.7 1.5 1.5S18.3 11 17.5 11z" />
        </svg>
      );
    case "rainbow":
      return (
        <svg {...filled}>
          <path d="M12 3a9 9 0 0 1 9 9h-3a6 6 0 0 0-12 0H3a9 9 0 0 1 9-9zm0 4a5 5 0 0 1 5 5h-2a3 3 0 0 0-6 0H7a5 5 0 0 1 5-5zm0 4a1 1 0 0 1 1 1h-2a1 1 0 0 1 1-1z" />
        </svg>
      );
    case "planet":
      return (
        <svg {...stroked}>
          <circle cx="12" cy="12" r="5" />
          <ellipse cx="12" cy="12" rx="10" ry="3.5" transform="rotate(-20 12 12)" />
        </svg>
      );
    case "user":
      return (
        <svg {...filled}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6v1H4v-1z" />
        </svg>
      );
    case "key":
      return (
        <svg {...stroked}>
          <circle cx="8" cy="15" r="4" />
          <path d="M11 12l9-9M16 7l2 2M13 10l2 2" />
        </svg>
      );
    case "shield":
      return (
        <svg {...filled}>
          <path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5l8-3z" />
        </svg>
      );
    case "yarn":
      return (
        <svg {...stroked}>
          <circle cx="12" cy="12" r="9" />
          <path d="M5.5 8c3 2 3 6 6.5 6s4-4 6.5-6M5.5 16c3-2 3-6 6.5-6s4 4 6.5 6" />
        </svg>
      );
    case "teddy":
      return (
        <svg {...stroked}>
          <circle cx="12" cy="14" r="6" />
          <circle cx="8.5" cy="7" r="2.5" />
          <circle cx="15.5" cy="7" r="2.5" />
          <circle cx="9.5" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
          <path d="M10 16.5c1.2.8 2.8.8 4 0" />
        </svg>
      );
    case "octopus":
      return (
        <svg {...stroked}>
          <circle cx="12" cy="9" r="5" />
          <circle cx="10.5" cy="8" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="13.5" cy="8" r="0.8" fill="currentColor" stroke="none" />
          <path d="M6 12c-1.5 3-2 5-1.5 8M9.5 13c-.5 3-.5 5.5 0 8M12 14v7M14.5 13c.5 3 .5 5.5 0 8M18 12c1.5 3 2 5 1.5 8" />
        </svg>
      );
    case "egg":
      return (
        <svg {...stroked}>
          <ellipse cx="12" cy="13" rx="7" ry="9" />
        </svg>
      );
    case "snowflake":
      return (
        <svg {...stroked}>
          <path d="M12 2v20M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" />
          <path d="M12 2v20M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" transform="rotate(60 12 12)" />
          <path d="M12 2v20M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" transform="rotate(120 12 12)" />
        </svg>
      );
    case "tree":
      return (
        <svg {...filled}>
          <path d="M12 2l5 7h-3l4 6h-4l3 5H7l3-5H6l4-6H7l5-7zM11 20h2v3h-2z" />
        </svg>
      );
    case "snowman":
      return (
        <svg {...filled}>
          <circle cx="12" cy="6.5" r="4" />
          <circle cx="12" cy="16.5" r="5.5" />
          <circle cx="10.7" cy="5.8" r="0.7" fill="#1e1b5a" />
          <circle cx="13.3" cy="5.8" r="0.7" fill="#1e1b5a" />
        </svg>
      );
    case "nine":
      return (
        <svg {...base}>
          <text
            x="12"
            y="17"
            textAnchor="middle"
            fontSize="15"
            fontWeight="800"
            fill="currentColor"
            fontFamily="inherit"
          >
            9
          </text>
        </svg>
      );
    default:
      return (
        <svg {...filled}>
          <circle cx="12" cy="12" r="10" />
        </svg>
      );
  }
}


// ---------------------------------------------------------------------------
// Sparkle — tiny animated starburst (sm+ only, SVG)
// ---------------------------------------------------------------------------
function Sparkle({ delay = 0, className }) {
  // Pure CSS transform/opacity animation so the browser can run every
  // sparkle off the main thread — keeps dozens of concurrent loops off
  // the JS thread on older phones.
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={cn("hidden sm:block h-4 w-4", className)}
      style={{ animation: `bh-sparkle 3s ease-in-out ${delay}s infinite`, fill: "#ffca28" }}
    >
      <path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// ProgressBadge — the child's streak and mistake record for one game
// ---------------------------------------------------------------------------
// The badge reads a summary ROW, whose fields are `bestStreak`, `bestStars`
// and `avgMistakes` — not `stars`/`peakStreak`.
//
// It previously read `progress.stars` and `progress.peakStreak`, neither of
// which the summary endpoint returns, so both fell through to 0 and the
// `!stars && !streak` guard below returned null every time. The badge never
// rendered for anyone.
//
// LAYOUT: renders pills ONLY — it deliberately owns no margin and no
// positioning. The CARD places it, as an absolute overlay (see GameCard). It
// used to sit in normal flow, which meant a child who had played a game made
// that one card taller than its neighbours and the whole grid staggered. An
// overlay keeps every card exactly the same size whether the badges are there
// or not, which is what "the cards stay the same, just badges appear" means.
function ProgressBadge({ progress, className = "" }) {
  if (!progress) return null;
  // Rounded for display: this is the per-play average, so it's fractional.
  const wrong = Math.round(progress.avgMistakes ?? 0);
  const streak = progress.bestStreak ?? 0;
  // Nothing worth showing until the child has actually played: a zero-wrong
  // pill would appear on every untouched game card.
  if (!streak && !progress.timesPlayed) return null;

  return (
    // ONE ROW, right-aligned, placed by the card. A column of two pills pushed
    // down into the card's title on a narrow card; a row stays in the top band
    // underneath the number badge, where nothing else is drawn.
    <div className={cn("pointer-events-none flex flex-row items-center justify-end gap-1", className)}>
      {streak > 0 && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 15 }}
          title={`Best streak: ${streak}`}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-black text-white shadow-md ring-2 ring-white/60"
          style={{
            fontFamily: FONT,
            background: "linear-gradient(135deg, #ff9ecb 0%, #ff4fa3 50%, #d6127a 100%)",
          }}
        >
          <Icon name="fire" size="0.8em" />
          <span className="drop-shadow-sm">{streak}</span>
        </motion.span>
      )}
      {wrong > 0 && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 15, delay: 0.1 }}
          title={`${wrong} wrong per play on average`}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-black text-white shadow-md ring-2 ring-white/60"
          style={{
            fontFamily: FONT,
            background: "linear-gradient(135deg, #c4b5fd 0%, #8b5cf6 50%, #6d28d9 100%)",
          }}
        >
          <span className="drop-shadow-sm">❌ {wrong}</span>
        </motion.span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// TrophyPointsToken — what playing THIS game is worth
// ---------------------------------------------------------------------------
// Trophies are a LEADERBOARD currency only; they never change the stats a
// teacher reads (see src/games/trophyPoints.js). The child is told the stake
// before they tap Play, which is the whole point: a featured game pays +4 and
// that has to be visible, not buried in a rules page.
//
// A STRIKED COIN, not a pill. The earlier version was a flat 20px "🏆 +4"
// capsule, then a tall plaque captioned "TROPHIES" — the caption was noise (the
// trophy glyph already says what the number means) and the plaque was narrow
// and boxy. This is a round medal: the glyph and the number share one circle,
// which reads instantly as "this many trophies" with no words at all.
//
// It is an ABSOLUTE overlay in GameCard, so it cannot change a card's size —
// the "cards stay the same, just badges appear" rule. At 46–52px it clears the
// CENTRED icon stage beside it and never crowds the artwork or the title.
//
// NO animation. A gloss sweep across the face was tried and removed: this
// element is repeated once per card, so a dozen of them swept in unison read as
// a shimmering page rather than as one reward, and it was the only thing on the
// grid moving on arrival. The coin is a static object; the halo behind it is
// painted once and left alone.
function TrophyPointsToken({ points }) {
  return (
    <div
      className="relative"
      title={`Earn ${points} trophies every time you finish this game`}
      aria-label={`Worth ${points} trophies per play`}
    >
      {/* Static halo — a radial gradient rather than a blurred box, so it hugs
          the round shape instead of showing a square shadow. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-2 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(253,224,71,0.55) 0%, rgba(251,191,36,0.22) 48%, transparent 74%)",
        }}
      />

      <div
        className="relative flex h-[46px] w-[46px] flex-col items-center justify-center rounded-full text-amber-950 shadow-lg ring-2 ring-white/90 sm:h-[52px] sm:w-[52px]"
        style={{
          fontFamily: FONT,
          // Light at the top-left, deep at the bottom-right: the classic coin
          // read, and what makes the rim look struck rather than printed.
          background:
            "radial-gradient(circle at 32% 24%, #fffdf2 0%, #fde68a 26%, #fbbf24 58%, #b45309 100%)",
          boxShadow:
            "0 5px 12px -4px rgba(120,53,15,0.65), inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -2px 5px rgba(146,64,14,0.45)",
        }}
      >
        {/* Inner rim: one faint ring just inside the edge, which is what a real
            coin has and what stops the gradient reading as a plain blob. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] rounded-full ring-1 ring-amber-700/25"
        />

        <span className="relative -mb-px flex items-center justify-center text-amber-800/90">
          <Icon name="trophy" size="0.85em" />
        </span>

        <span className="relative text-[15px] font-black leading-none tracking-tight drop-shadow-[0_1px_0_rgba(255,255,255,0.75)] sm:text-[17px]">
          +{points}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// LockOverlay — vector lock with sparkles
// ---------------------------------------------------------------------------
function LockOverlay() {
  return (
    <div
      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 sm:gap-3 rounded-[inherit] overflow-hidden"
      style={{ background: "linear-gradient(165deg, rgba(11,30,70,0.66) 0%, rgba(24,44,92,0.76) 100%)" }}
    >
      <Sparkle delay={0} className="absolute top-4 sm:top-6 left-5 sm:left-8 h-4 w-4 sm:h-5 sm:w-5" />
      <Sparkle delay={0.6} className="absolute top-7 sm:top-10 right-6 sm:right-10 h-3.5 w-3.5 sm:h-4 sm:w-4" />
      <Sparkle delay={1.1} className="absolute bottom-8 sm:bottom-10 left-7 sm:left-12 h-3.5 w-3.5 sm:h-4 sm:w-4" />

      {/* Locked-card badge: CSS keyframe, and only on the lock overlay that is
          actually rendered. While it was a Framer loop it ran for every locked
          card for as long as the page stayed open. */}
      <span className="flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-2xl sm:rounded-3xl bg-gradient-to-br from-white to-slate-100 text-2xl sm:text-3xl text-slate-700 shadow-lg sm:shadow-2xl ring-2 sm:ring-4 ring-white/60 animate-[bh-bob_2.4s_ease-in-out_infinite]">
        <Icon name="lock" size="1em" />
      </span>

      <motion.span
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="rounded-full px-3 py-1 sm:px-4 sm:py-1.5 text-[11px] sm:text-xs font-black shadow-md sm:shadow-lg ring-2 ring-white/70"
        style={{
          fontFamily: FONT,
          color: "#1e293b",
          background: "linear-gradient(135deg, #ffe486 0%, #ffca28 50%, #ff8a3d 100%)",
        }}
      >
        Coming soon
      </motion.span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// WobbleIcon — the game card's art with a gentle bob. Renders the game's icon
// IMAGE when it has one (see gameIcons.js) and falls back to its catalogue
// emoji otherwise, so a game without art still reads. Vector icons are used
// everywhere else in the page chrome.
// ---------------------------------------------------------------------------
// Card art box for the IMAGE. It tracks the 48px→72px range the old emoji
// occupied across the breakpoints. The emoji fallback keeps that original
// responsive text scale (CARD_EMOJI_SIZE) rather than this single width — an
// emoji is a glyph, so it is sized in text units, not a box.
const CARD_ICON_SIZE = "clamp(4rem, 15vw, 6rem)";
const CARD_EMOJI_SIZE = "text-5xl sm:text-6xl md:text-7xl";

function WobbleIcon({ game, isOpen = true }) {
  // The perpetual bob is a CSS transform animation (compositor-driven, one
  // per card but off the JS thread); hover/tap stay as transient Framer
  // gestures on an inner element so they don't fight the idle bob.
  return (
    <span className={cn("inline-block", isOpen && "animate-[bh-card-bob_4s_ease-in-out_infinite]")}>
      <motion.span
        className="inline-block drop-shadow-[0_4px_6px_rgba(0,0,0,0.16)] sm:drop-shadow-[0_8px_12px_rgba(0,0,0,0.18)]"
        whileHover={isOpen ? { scale: 1.08 } : {}}
        whileTap={isOpen ? { scale: 0.92 } : {}}
      >
        <GameIcon
          game={game}
          size={CARD_ICON_SIZE}
          emojiClassName={CARD_EMOJI_SIZE}
        />
      </motion.span>
    </span>
  );
}

// ===========================================================================
// TIMER + LEADERBOARD — compact infographic podium card
// ===========================================================================

function TimerLeaderboardCard({ classId, playerName }) {
  // Only used to decide whether the timer strip (and its divider) render at
  // all — the Weekly Champions section below always shows regardless.
  const nextScheduled = useNextScheduledGame();

  const [state, setState] = useState({
    classId: null,
    leaderboard: [],
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const data = await fetchLeaderboard(classId);
      if (!cancelled) {
        setState({ classId, leaderboard: data, loading: false });
      }
    };
    load();
    // Only poll while the tab is actually on screen. A classroom tablet left
    // open all day would otherwise hit the API every minute for a leaderboard
    // nobody can see — and wake a sleeping Render instance for it. Coming back
    // to the tab refreshes immediately, so the board is never stale on return.
    const poll = () => {
      if (document.visibilityState === "visible") load();
    };
    const interval = setInterval(poll, 60_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [classId]);

  const loading = state.classId !== classId || state.loading;
  const leaderboard = state.classId === classId ? state.leaderboard : [];
  const top3 = leaderboard.slice(0, 3);

  const playerRank = leaderboard.findIndex((e) => e.playerName === playerName);
  const playerEntry =
    playerRank >= 0 ? { ...leaderboard[playerRank], rank: playerRank + 1 } : null;

  const medalColors = ["#a78bfa", "#67e8f9", "#f472b6"];
  const podiumBg = [
    "linear-gradient(180deg, #c4b5fd 0%, #8b5cf6 55%, #6d28d9 100%)",
    "linear-gradient(180deg, #a5f3fc 0%, #22d3ee 55%, #0891b2 100%)",
    "linear-gradient(180deg, #f9a8d4 0%, #ec4899 55%, #db2777 100%)",
  ];
  const podiumHeights = ["h-20 sm:h-28", "h-14 sm:h-20", "h-12 sm:h-16"];

  return (
    <div
      className="bh-panel relative mx-auto w-full max-w-2xl overflow-hidden rounded-[1.75rem] sm:rounded-[2rem] border-[3px] sm:border-4 border-sky-100/30 shadow-xl sm:shadow-2xl inset-shadow-2xs inset-shadow-white/40"
      style={GLASS_STYLE}
    >
      {/* Decorative winter scene: cover + bottom anchor keeps the trees and the
          cottage in frame at every card height. Its transparent sky lets the
          page background through, so there is no scrim darkening it. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `url("${CHAMPIONS_ARTWORK}")`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          backgroundRepeat: "no-repeat",
        }}
      />

      {/* Timer strip — the banner hides itself when nothing is scheduled, and
          its divider goes with it so the Weekly Champions card keeps its
          normal spacing rather than showing a stray line. */}
      {nextScheduled && (
        <>
          <div className="relative px-3 pt-4 sm:px-6 sm:pt-5">
            <NextGameTimer withTopOffset={false} />
          </div>
          <div className="relative mx-4 sm:mx-6 mt-3 sm:mt-4 h-1 rounded-full bg-gradient-to-r from-sky-300 via-indigo-300 to-teal-200" />
        </>
      )}

      {/* Leaderboard */}
      <div className="relative px-3 py-4 sm:px-6 sm:py-6" style={{ fontFamily: FONT }}>
        <div className="mb-3 sm:mb-4 flex items-center justify-center gap-2 sm:gap-3">
          {/* CSS keyframe rather than a Framer loop. This ornament sits in the
              first screenful and would otherwise tick the main thread forever,
              including long after the child has scrolled past it. */}
          <span className="text-3xl sm:text-4xl md:text-5xl text-sky-200 animate-[bh-title-tilt_3.5s_ease-in-out_infinite]">
            <Icon name="trophy" size="1em" />
          </span>
          <h2
            className="text-lg sm:text-xl md:text-2xl font-black"
            style={{
              fontFamily: FONT,
              color: TEXT_DARK,
              background: "linear-gradient(135deg, #bae6fd 0%, #c4b5fd 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            Weekly Champions
          </h2>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 sm:gap-3 py-4 sm:py-6">
            <span className="h-7 w-7 sm:h-8 sm:w-8 animate-spin rounded-full border-[3px] sm:border-4 border-sky-300 border-t-transparent border-l-indigo-300 border-b-cyan-200" />
            <p className="text-xs sm:text-sm font-bold" style={{ color: TEXT_SOFT }}>
              Loading champions…
            </p>
          </div>
        ) : top3.length === 0 ? (
          <div className="py-4 sm:py-6 text-center">
            <div className="text-4xl sm:text-5xl text-violet-500 animate-[bh-rock_2.4s_ease-in-out_infinite]">
              <Icon name="gamepad" size="1em" />
            </div>
            <p className="mt-2 sm:mt-3 text-sm sm:text-base font-bold" style={{ color: TEXT_SOFT }}>
              Play games to appear on the leaderboard!
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs font-semibold" style={{ color: TEXT_MUTED }}>
              Top players earn a special trophy each week
            </p>
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-4">
            {/* Podium */}
            <div className="flex items-end justify-center gap-1.5 sm:gap-4 pt-2 sm:pt-4">
              {/* 2nd place */}
              {top3[1] && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15, type: "spring", stiffness: 280, damping: 22 }}
                  className="flex flex-1 max-w-[4.8rem] sm:max-w-[7rem] flex-col items-center"
                >
                  <div className="mb-1 sm:mb-2 text-xl sm:text-3xl" style={{ color: medalColors[1] }}>
                    <Icon name="medal" size="1em" />
                  </div>
                  <div
                    className="w-full truncate text-center text-[10px] sm:text-xs font-black px-0.5"
                    style={{ color: TEXT_DARK }}
                    title={top3[1].playerName}
                  >
                    {top3[1].playerName}
                  </div>
                  <div className="mt-0.5 sm:mt-1 flex items-center gap-0.5 rounded-full bg-cyan-100 px-1.5 sm:px-2 py-0.5 text-xs sm:text-sm font-black ring-1 ring-cyan-200" style={{ color: "#155e75" }}>
                    <span className="text-sm sm:text-base">{top3[1].trophies}</span>
                    <Icon name="trophy" size="1.1em" className="text-cyan-600" />
                  </div>
                  <div className="mt-1.5 sm:mt-2 w-full flex flex-col items-center">
                    <div
                      className={cn(
                        "w-full rounded-t-xl sm:rounded-t-2xl rounded-b-md shadow-md sm:shadow-lg ring-1 sm:ring-2 ring-white/70 flex flex-col-reverse items-center justify-end pb-1 sm:pb-2",
                        podiumHeights[1]
                      )}
                      style={{ background: podiumBg[1] }}
                    >
                      <span className="text-xl sm:text-3xl font-black text-white drop-shadow-sm leading-none">
                        2<span className="text-[10px] sm:text-sm align-super">nd</span>
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* 1st place */}
              {top3[0] && (
                <motion.div
                  initial={{ opacity: 0, y: 28, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.05, type: "spring", stiffness: 300, damping: 20 }}
                  className="flex flex-1 max-w-[5.8rem] sm:max-w-[9rem] flex-col items-center -mt-3 sm:-mt-6"
                >
                  <div className="mb-0.5 text-2xl sm:text-5xl text-sky-200 animate-[bh-crown-sway_2.6s_ease-in-out_infinite]">
                    <Icon name="crown" size="1em" />
                  </div>
                  <div className="mb-1 sm:mb-2 text-2xl sm:text-4xl" style={{ color: medalColors[0] }}>
                    <Icon name="medal" size="1em" />
                  </div>
                  <div
                    className="w-full truncate text-center text-[10px] sm:text-sm font-black px-0.5"
                    style={{ color: TEXT_DARK }}
                    title={top3[0].playerName}
                  >
                    {top3[0].playerName}
                  </div>
                  <div className="mt-0.5 sm:mt-1 flex items-center gap-0.5 rounded-full bg-violet-200/80 px-1.5 sm:px-2.5 py-0.5 text-xs sm:text-sm font-black ring-1 sm:ring-2 ring-violet-300" style={{ color: "#4c1d95" }}>
                    <span className="text-sm sm:text-base">{top3[0].trophies}</span>
                    <Icon name="trophy" size="1.1em" className="text-violet-600" />
                  </div>
                  <div className="mt-1.5 sm:mt-2 w-full flex flex-col items-center">
                    <div
                      className={cn(
                        "w-full rounded-t-2xl sm:rounded-t-3xl rounded-b-md sm:rounded-b-lg shadow-[0_0_22px_4px_rgba(196,181,253,0.5)] sm:shadow-[0_0_30px_8px_rgba(196,181,253,0.5)] ring-2 sm:ring-4 ring-violet-300/70 flex flex-col-reverse items-center justify-end pb-1 sm:pb-2",
                        podiumHeights[0]
                      )}
                      style={{ background: podiumBg[0] }}
                    >
                      <span className="text-2xl sm:text-4xl font-black text-violet-50 drop-shadow-sm leading-none">
                        1<span className="text-xs sm:text-base align-super">st</span>
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* 3rd place */}
              {top3[2] && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25, type: "spring", stiffness: 280, damping: 22 }}
                  className="flex flex-1 max-w-[4.8rem] sm:max-w-[7rem] flex-col items-center"
                >
                  <div className="mb-1 sm:mb-2 text-xl sm:text-3xl" style={{ color: medalColors[2] }}>
                    <Icon name="medal" size="1em" />
                  </div>
                  <div
                    className="w-full truncate text-center text-[10px] sm:text-xs font-black px-0.5"
                    style={{ color: TEXT_DARK }}
                    title={top3[2].playerName}
                  >
                    {top3[2].playerName}
                  </div>
                  <div className="mt-0.5 sm:mt-1 flex items-center gap-0.5 rounded-full bg-pink-100 px-1.5 sm:px-2 py-0.5 text-xs sm:text-sm font-black ring-1 ring-pink-200" style={{ color: "#9d174d" }}>
                    <span className="text-sm sm:text-base">{top3[2].trophies}</span>
                    <Icon name="trophy" size="1.1em" className="text-pink-500" />
                  </div>
                  <div className="mt-1.5 sm:mt-2 w-full flex flex-col items-center">
                    <div
                      className={cn(
                        "w-full rounded-t-xl sm:rounded-t-2xl rounded-b-md shadow-md sm:shadow-lg ring-1 sm:ring-2 ring-white/70 flex flex-col-reverse items-center justify-end pb-1 sm:pb-2",
                        podiumHeights[2]
                      )}
                      style={{ background: podiumBg[2] }}
                    >
                      <span className="text-xl sm:text-3xl font-black text-white drop-shadow-sm leading-none">
                        3<span className="text-[10px] sm:text-sm align-super">rd</span>
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            {/* Player's own rank */}
            {playerEntry && playerEntry.rank > 3 && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.6, type: "spring", stiffness: 320, damping: 24 }}
                className="relative overflow-hidden rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2 sm:py-3 shadow-md sm:shadow-lg ring-1 sm:ring-2 ring-white/25 backdrop-blur-md"
                style={{
                  // Dark navy-to-indigo wash, translucent so the snow still shows
                  // through: the old 16%-alpha pastel gradient was too close to
                  // the artwork behind it and the name/rank washed out.
                  background:
                    "linear-gradient(135deg, rgba(15,23,42,0.38) 0%, rgba(30,58,138,0.28) 100%)",
                }}
              >
                <div className="absolute -right-5 -top-5 text-5xl sm:text-7xl opacity-10 text-violet-500">
                  <Icon name="target" size="1em" />
                </div>
                <div className="relative flex items-center justify-between gap-2 sm:gap-3">
                  <span
                    className="inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-xl sm:rounded-2xl text-xs sm:text-base font-black text-white shadow-md sm:shadow-lg ring-1 sm:ring-2 ring-white/60"
                    style={{ background: "linear-gradient(135deg, #9b51e0 0%, #6d28d9 100%)" }}
                  >
                    #{playerEntry.rank}
                  </span>
                  <span className="flex-1 truncate text-xs sm:text-base md:text-lg font-black" style={{ color: TEXT_DARK }}>
                    {playerEntry.playerName}
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 rounded-full px-2 sm:px-3 py-1 text-[10px] sm:text-xs font-black text-white shadow-sm sm:shadow-md ring-1 sm:ring-2 ring-white/60"
                    style={{ background: "linear-gradient(135deg, #ffca28 0%, #f59e0b 100%)" }}
                  >
                    <span className="text-sm sm:text-base">{playerEntry.trophies}</span>
                    <Icon name="trophy" size="1em" />
                  </span>
                </div>
              </motion.div>
            )}
          </div>
        )}


      </div>
    </div>
  );
}

// ===========================================================================
// CARD LIGHTS — the fairy-light garland drawn behind a card's content
// ===========================================================================
//
// Shared by GameCard and SurpriseCard so the two can never drift apart.
//
// Sizing: `w-full` + `h-auto` derives the box purely from the card's width, so
// the source 2:1 aspect is preserved exactly at every breakpoint and through
// the hover lift / tap scale — the artwork can never be squashed or letterboxed.
// `inset-x-0` plus each card's own `overflow-hidden` keeps it inside the rounded
// corners. Callers render this as their FIRST child, so it paints under the
// shine, pattern, badges and icon with no z-index needed.
//
// Glow: `drop-shadow` rather than `box-shadow`, because this artwork is
// transparent apart from the bulbs and string — drop-shadow follows the alpha
// channel, so only the lights bloom instead of a dark rectangle appearing round
// the image. The small blur softens the bulbs into the card.
//
// `flip` mirrors it on the X axis. The garland is asymmetric (two sagging
// strands with the bulbs bunched left of centre), so alternating cards read as
// varied rather than stamped. Mirroring is a transform, so it costs nothing.
//
// Not rendered on low-power devices: one filtered image per card is exactly the
// per-card cost that mode exists to avoid. index.css also strips the blur there
// as a belt-and-braces measure.
function CardLights({ flip = false }) {
  const lowPower = useLowPower();
  if (lowPower) return null;

  return (
    <img
      src={GAME_CARD_LIGHTS}
      alt=""
      aria-hidden="true"
      draggable={false}
      loading="lazy"
      decoding="async"
      // Pure ornament: never let it compete with the logo or the game icons.
      fetchPriority="low"
      className="game-card-lights pointer-events-none absolute inset-x-0 top-0 h-auto w-full select-none"
      style={{
        objectFit: "contain",
        filter:
          "blur(0.6px) drop-shadow(0 0 6px rgba(255,208,120,0.75)) drop-shadow(0 0 16px rgba(255,176,64,0.45))",
        transform: flip ? "scaleX(-1)" : undefined,
      }}
    />
  );
}

// ===========================================================================
// GAME CARD
// ===========================================================================

// Memoised. The parent re-renders on unrelated state — the loading overlay
// target, the greeting tick, leaderboard polling, progress fetches — and
// without this every one of those rebuilt the entire grid. Props here are all
// stable (registry objects, a callback from useCallback, primitives), so the
// comparison is cheap and the skip is real.
//
// Plain `memo(function …)`, NOT `memo(motion.create(function …))`: the card
// passes no motion props to itself, so the motion.create wrapper only added a
// second component layer (and a visual-element + ref plumbing) per card for no
// effect. The animated element is the motion.div this component renders.
const GameCard = memo(function GameCard({
  game,
  index,
  progress,
  isTeacher,
  isFeatured,
  onOpen,
  reduceMotion,
}) {
  const isOpen = isTeacher || game.unlocked;
  const displayNumber = game.displayNumber ?? "";
  // Leaderboard value of one completed play here: featured 4, main 3,
  // previous 2 (see src/games/trophyPoints.js). Shown on the card so the child
  // knows the stake before tapping, and derived from the SAME row the badge and
  // the server read.
  const trophyPoints = gameTrophyPoints(game);
  const gradient = isOpen
    ? game.cardGradient || CARD_GRADIENTS[index % CARD_GRADIENTS.length]
    : LOCKED_GRADIENT;

  // The entrance is a four-property spring per card, and every card in the grid
  // starts one on mount. On a weak phone that is a dozen-plus concurrent spring
  // simulations plus the transforms they drive, landing exactly when the page
  // is already busy — the classic "janky first scroll". Low-power devices get
  // the cards in place immediately instead; nothing is lost but a flourish.
  //
  // Read from the store here rather than passed in: this component is rendered
  // from three different sections, and a primitive selector costs one cheap
  // subscription while prop-drilling it through each call site would be easy to
  // forget. It re-renders only if lowPower actually flips, which it does once.
  const lowPower = useLowPower();
  const skipEntrance = reduceMotion || lowPower;

  return (
    // The entrance plays when the card scrolls into view (once), not on mount.
    // On mount EVERY card — including the ones far below the fold that the
    // child cannot see yet — started a spring simulation at the same moment the
    // page was busiest, and by the time the child scrolled down those cards had
    // long finished animating unseen. Triggering on view spends the springs
    // only on cards that are actually visible, and the flourish is still seen.
    //
    // The stagger delay is per ROW (`index % 3`), not cumulative: the old
    // `index * 0.07` made the 12th card wait ~0.9s before it even began.
    <motion.div
      initial={skipEntrance ? false : { opacity: 0, y: 40, scale: 0.92, rotate: -2 }}
      whileInView={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={
        skipEntrance
          ? { duration: 0 }
          : { delay: 0.04 + (index % 3) * 0.07, type: "spring", stiffness: 280, damping: 22 }
      }
      className="group/card relative cv-card"
      style={{ fontFamily: FONT }}
    >
      {isOpen && (
        // `group-hover/card`, not `group-hover`: this glow is a SIBLING of the
        // link that carries `group`, so the unnamed variant never matched and
        // the intended brighten-on-hover never fired. The named group lives on
        // this wrapper, which contains both.
        <div
          className="card-glow hidden sm:block absolute -inset-3 rounded-[2rem] opacity-35 blur-2xl -z-10 transition-opacity duration-300 group-hover/card:opacity-60 group-focus-within/card:opacity-60"
          style={{ background: gradient }}
        />
      )}

      <MotionLink
        to={isOpen ? game.to : "#"}
        aria-disabled={!isOpen}
        tabIndex={isOpen ? 0 : -1}
        onClick={(e) => {
          if (!isOpen) {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          onOpen?.(game.to);
        }}
        whileHover={isOpen ? { y: -8, transition: { duration: 0.18, ease: "easeOut" } } : {}}
        whileTap={isOpen ? { y: 0, scale: 0.97 } : {}}
        // `transition-shadow`, not `transition-all`: Framer drives this
        // element's transform (whileHover/whileTap) by writing inline styles
        // every frame, and a CSS `transition: all` on top of that smooths each
        // of those writes a second time — the hover lift felt mushy and cost
        // extra style work. Only the shadow/ring should be CSS-transitioned.
        className={cn(
          "group relative flex flex-col overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] p-4 sm:p-6 md:p-7 shadow-lg sm:shadow-2xl ring-[3px] sm:ring-4 ring-white/70 transition-shadow duration-200 outline-none focus-visible:ring-cyan-200 focus-visible:ring-[5px]",
          isOpen ? "cursor-pointer" : "cursor-not-allowed"
        )}
        style={{ background: gradient }}
      >
        {/* Alternating mirror keeps a long grid from looking stamped — every
            other card hangs its garland the other way. */}
        <CardLights flip={index % 2 === 1} />

        {!isOpen && <LockOverlay />}

        {/* Pattern overlay */}
        <div
          className="hidden sm:block pointer-events-none absolute inset-0 opacity-18"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 30%, rgba(255,255,255,0.9) 0 2px, transparent 2.5px), radial-gradient(circle at 70% 60%, rgba(255,255,255,0.7) 0 1.5px, transparent 2px), radial-gradient(circle at 40% 85%, rgba(255,255,255,0.8) 0 2px, transparent 2.5px), radial-gradient(circle at 85% 15%, rgba(255,255,255,0.7) 0 1.5px, transparent 2px)",
            backgroundSize: "120px 120px, 90px 90px, 140px 140px, 100px 100px",
          }}
        />

        {/* Inner shine */}
        <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/30 via-white/8 to-black/15 sm:from-white/40 sm:via-white/10 sm:to-black/20" />

        {/* Snow cap: a scalloped drift along the top edge of every playable card,
            so the cards look like they are wearing snow. Two static gradients on
            one tiny element — no image, no filter, no animation. z-[5] keeps it
            under the badges and pills that sit in the top corners. */}
        {isOpen && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-3 sm:h-4 opacity-90"
            style={{
              backgroundImage:
                "linear-gradient(#fff, #fff), radial-gradient(circle at 50% 0, #fff 0 52%, rgba(255,255,255,0) 56%)",
              backgroundSize: "100% 4px, 22px 100%",
              backgroundRepeat: "no-repeat, repeat-x",
            }}
          />
        )}

        {/* Corner light/shade. Radial gradients rather than `blur-2xl` discs:
            same soft falloff, but no filter pass — and these repeat on every
            card, so three fewer blur layers per card on desktop. */}
        <div
          className="hidden sm:block pointer-events-none absolute -top-10 -right-10 h-40 w-40 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 68%)" }}
        />
        <div
          className="hidden sm:block pointer-events-none absolute -bottom-12 -left-12 h-44 w-44 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(0,0,0,0.10) 0%, rgba(0,0,0,0) 68%)" }}
        />

        {/* Game number badge — bonus games get a "BONUS" pill instead of a digit */}
        {displayNumber !== "" &&
          (game.isBonus ? (
            <motion.div
              whileHover={isOpen ? { scale: 1.06 } : {}}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-10 flex items-center gap-1 rounded-full px-2 py-1 sm:px-2.5 sm:py-1.5 text-[9px] sm:text-xs font-black uppercase tracking-wider text-white shadow-lg sm:shadow-xl ring-2 sm:ring-4 ring-white/60"
              style={{ fontFamily: FONT, background: "linear-gradient(145deg, rgba(11,30,70,0.55) 0%, rgba(11,30,70,0.75) 100%)" }}
            >
              <Icon name="star" size="0.8em" className="text-amber-300" />
              BONUS
            </motion.div>
          ) : (
            <motion.div
              whileHover={isOpen ? { scale: 1.1, rotate: 10 } : {}}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-10 flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl text-sm sm:text-lg font-black text-white shadow-lg sm:shadow-xl ring-2 sm:ring-4 ring-white/60"
              style={{ fontFamily: FONT, background: "linear-gradient(145deg, rgba(11,30,70,0.4) 0%, rgba(11,30,70,0.6) 100%)" }}
            >
              {displayNumber}
            </motion.div>
          ))}

        {/* Teacher-only: player-facing lock state indicator */}
        {isTeacher && (
          <div className="absolute bottom-3 right-3 z-10">
            <span
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full text-sm shadow-md ring-2 ring-white/70",
                game.unlocked ? "bg-emerald-500 text-white" : "bg-slate-600 text-white"
              )}
              title={game.unlocked ? "Unlocked for players" : "Locked for players"}
              aria-label={game.unlocked ? "Unlocked for players" : "Locked for players"}
            >
              <Icon name={game.unlocked ? "unlock" : "lock"} size="0.9em" />
            </span>
          </div>
        )}

        {/* LEFT COLUMN — featured pill, then the per-play trophy stake.
            One absolutely-positioned stack so neither item can change the
            card's height: the card's own content (icon, title, subtitle, Play)
            is untouched and every card in the grid stays identical whether or
            not it carries badges. This is the "cards stay the same, just
            badges appear" rule. */}
        <div className="absolute left-3 top-3 z-10 flex flex-col items-start gap-1.5 sm:left-4 sm:top-4">
          {isFeatured && (
            <motion.div
              initial={{ opacity: 0, scale: 0.7, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 18 }}
            >
              <div className="relative">
                <div
                  className="absolute -inset-1 -z-10 rounded-full opacity-70"
                  style={{ background: "radial-gradient(circle, rgba(103,232,249,0.5) 0%, transparent 72%)" }}
                />
                <div
                  className="relative flex items-center gap-1 rounded-full px-2.5 py-1 sm:px-3 sm:py-1 text-[9px] sm:text-xs font-black tracking-wide text-indigo-950 ring-1 ring-white/80 shadow-md"
                  style={{
                    fontFamily: FONT,
                    background: "linear-gradient(135deg, #a5f3fc 0%, #c4b5fd 100%)",
                  }}
                >
                  <Icon name="star" size="0.8em" className="text-fuchsia-500" />
                  FEATURED
                </div>
              </div>
            </motion.div>
          )}
          {/* The per-play trophy token, directly under the FEATURED pill when
              there is one. The column's own gap sets the spacing, so a
              non-featured card simply starts with the token. */}
          {isOpen && <TrophyPointsToken points={trophyPoints} />}
        </div>

        {/* The child's own record for this game — an overlay under the number
            badge. It used to sit in the card's flow, so a played game was
            taller than an unplayed one and the grid rows staggered. */}
        {isOpen && (
          <div className="absolute right-3 top-[3.25rem] z-10 sm:right-4 sm:top-[4.5rem]">
            <ProgressBadge progress={progress} />
          </div>
        )}


        {/* Sparkle. Only the lower-right one now: the upper-left corner belongs
            to the badge column, and two decorations in one corner reads as a
            bug rather than as sparkle. */}
        {isOpen && (
          <Sparkle delay={0.4 + index * 0.1} className="absolute bottom-20 sm:bottom-24 right-3 sm:right-4 h-2.5 w-2.5 sm:h-3 sm:w-3 z-10" />
        )}

        {/* Icon stage */}
        <div className="relative z-10 mb-3 sm:mb-4 flex h-16 sm:h-24 items-center justify-center">
          {/* Icon halo as a gradient, not a blurred disc (see corner note above). */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div
              className="h-24 w-24 sm:h-40 sm:w-40 rounded-full"
              style={{ background: "radial-gradient(circle, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.16) 40%, rgba(255,255,255,0) 70%)" }}
            />
          </div>
          <WobbleIcon game={game} isOpen={isOpen} />
        </div>

        {/* Title */}
        <h3
          className="relative z-10 text-balance text-center text-base sm:text-lg md:text-xl leading-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.2)] sm:drop-shadow-[0_3px_6px_rgba(0,0,0,0.25)]"
          style={{ fontFamily: FONT, fontWeight: 800 }}
        >
          {game.title}
        </h3>

        {/* Subtitle. Rendered in full, not truncated at the first "\n".
            The catalogue subtitle is authored as two lines (topic, then the
            skill in brackets), and dropping the second one silently lost real
            information — "Ordinal Numbers & Positional Language" without
            "(Right & Left)". `whitespace-pre-line` renders the authored newline
            and collapses the surrounding spaces, and `break-words` keeps a long
            skill line from overflowing the card. */}
        <p
          className="relative z-10 mt-1 whitespace-pre-line break-words text-pretty text-center text-[11px] sm:mt-1.5 sm:text-sm leading-snug text-white/92 drop-shadow-sm font-medium sm:font-semibold"
          style={{ fontFamily: FONT, fontWeight: 500 }}
        >
          {game.subtitle}
        </p>

        {/* Play button. The streak/mistake badges are an absolute overlay near
            the number badge now (see above), so they no longer sit here in the
            card's flow — that is what used to make a played game's card taller
            than an unplayed one. */}
        {isOpen && (
          <div className="relative z-10 mt-4 sm:mt-5 flex justify-center">
            <motion.span
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.95 }}
              className="relative overflow-hidden inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-4 py-2 sm:px-7 sm:py-3 text-xs sm:text-base font-black text-white shadow-md sm:shadow-[0_10px_25px_-5px_rgba(0,0,0,0.35)] ring-2 sm:ring-4 ring-white/60"
              style={{
                fontFamily: FONT,
                background: "linear-gradient(145deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.22) 100%)",
              }}
            >
              {/* Glint that sweeps across the button once per hover/focus. It
                  only moves while the card is being interacted with, so it costs
                  nothing at rest. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 -translate-x-full bg-gradient-to-r from-transparent via-white/45 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[320%] group-focus-visible:translate-x-[320%]"
              />
              <Icon name="play" size="0.8em" />
              Play now
              {/* Nudges forward when the card is hovered or focused, so the
                  button reads as "go" without any extra animation loop. */}
              <span className="inline-flex transition-transform duration-200 group-hover:translate-x-1 group-focus-visible:translate-x-1">
                <Icon name="arrowRight" size="0.9em" />
              </span>
            </motion.span>
          </div>
        )}
      </MotionLink>
    </motion.div>
  );
});

// ===========================================================================
// SurpriseCard — plays a random unlocked game each time it's tapped
// ===========================================================================
// Memoised for the same reason as GameCard: every prop is stable (a useMemo'd
// list, a useCallback, a boolean), so unrelated page re-renders skip it.
const SurpriseCard = memo(function SurpriseCard({ games, onOpen, reduceMotion }) {
  const [rolling, setRolling] = useState(false);
  const timerRef = useRef(null);
  // Same low-power rule as GameCard: no spring entrance on weak devices.
  const lowPower = useLowPower();
  const skipEntrance = reduceMotion || lowPower;

  // Clear the pending pick if the card unmounts mid-roll (e.g. the child taps a
  // different card), so it can't navigate somewhere after the fact.
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const launch = () => {
    if (rolling || games.length === 0) return;
    setRolling(true);
    // A brief dice-roll gives a "picked just for you" beat before we jump —
    // one short timeout (no interval), so it's cheap and always clears.
    timerRef.current = window.setTimeout(() => {
      const pick = games[Math.floor(Math.random() * games.length)];
      setRolling(false);
      onOpen(pick.to);
    }, 520);
  };

  const gradient =
    "linear-gradient(145deg,#fde68a 0%,#fbbf24 34%,#f472b6 68%,#a78bfa 100%)";

  return (
    <motion.div
      initial={skipEntrance ? false : { opacity: 0, y: 40, scale: 0.92, rotate: -2 }}
      whileInView={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      whileHover={{ y: -8, scale: 1.02 }}
      className="group/card relative"
      style={{ fontFamily: FONT }}
    >
      <div
        className="hidden sm:block absolute -inset-3 rounded-[2rem] opacity-45 blur-2xl -z-10 transition-opacity duration-300 group-hover/card:opacity-70 group-focus-within/card:opacity-70"
        style={{ background: gradient }}
      />
      <motion.button
        type="button"
        onClick={launch}
        whileTap={{ scale: 0.96 }}
        aria-label="Play a surprise random game"
        className="group relative flex h-full w-full flex-col overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] p-4 sm:p-6 md:p-7 shadow-lg sm:shadow-2xl ring-[3px] sm:ring-4 ring-white/70 cursor-pointer outline-none focus-visible:ring-cyan-200 focus-visible:ring-[5px]"
        style={{ background: gradient }}
      >
        {/* Same garland as the game cards, mirrored so the surprise tile does
            not look like a copy of the card beside it. First child, so it stays
            behind the shine, sparkles, dice and button. */}
        <CardLights flip />
        {/* Shine + sparkles */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/35 via-white/10 to-black/10" />
        <div
          className="hidden sm:block pointer-events-none absolute inset-0 opacity-18"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 30%, rgba(255,255,255,0.9) 0 2px, transparent 2.5px)",
            backgroundSize: "110px 110px",
          }}
        />
        <Sparkle delay={0} className="absolute top-3 left-3 h-3.5 w-3.5 sm:h-4 sm:w-4 z-10" />
        <Sparkle delay={0.8} className="absolute bottom-20 right-3 sm:bottom-24 sm:right-4 h-3 w-3 sm:h-3.5 sm:w-3.5 z-10" />

        {/* Icon stage — dice rolls while a game is being picked */}
        <div className="relative z-10 mb-3 sm:mb-4 flex h-16 sm:h-24 items-center justify-center">
          {/* Idle wobble is a CSS keyframe (it used to be an infinite Framer
              loop ticking the main thread for the life of the page). The roll
              itself is a one-shot Framer spin on the inner element, so the two
              never fight over the same transform. */}
          <span className={cn("inline-block", !rolling && "animate-[bh-dice_3s_ease-in-out_infinite]")}>
            <motion.span
              animate={rolling ? { rotate: 360, scale: [1, 1.25, 1] } : { rotate: 0, scale: 1 }}
              transition={rolling ? { duration: 0.5, ease: "easeInOut" } : { duration: 0 }}
              className="inline-block text-6xl sm:text-7xl md:text-8xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.2)]"
            >
              🎲
            </motion.span>
          </span>
        </div>

        <h3
          className="relative z-10 text-center text-base sm:text-lg md:text-xl font-black text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.25)]"
          style={{ fontFamily: FONT, fontWeight: 800 }}
        >
          Surprise me!
        </h3>
        <p className="relative z-10 mt-1 sm:mt-1.5 text-center text-[11px] sm:text-sm font-semibold text-white/95">
          {rolling ? "Picking a game…" : "Tap to play a random game"}
        </p>

        <div className="relative z-10 mt-4 sm:mt-5 flex justify-center">
          <span
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-4 py-2 sm:px-7 sm:py-3 text-xs sm:text-base font-black text-white shadow-md ring-2 sm:ring-4 ring-white/60"
            style={{
              fontFamily: FONT,
              background: "linear-gradient(145deg, rgba(255,255,255,0.25) 0%, rgba(0,0,0,0.22) 100%)",
            }}
          >
            <Icon name="dice" size="0.8em" />
            Play
            <span className="inline-flex transition-transform duration-200 group-hover:translate-x-1 group-focus-visible:translate-x-1">
              <Icon name="arrowRight" size="0.9em" />
            </span>
          </span>
        </div>
      </motion.button>
    </motion.div>
  );
});

// ===========================================================================
// Divider — polished gradient underline replacing the squiggle
// ===========================================================================

function Divider() {
  return (
    <div className="mt-1.5 sm:mt-2 flex items-center justify-center">
      <span
        className="h-1.5 sm:h-2 w-36 sm:w-56 rounded-full"
        style={{
          background:
            "linear-gradient(90deg, #f9a8d4 0%, #c4b5fd 24%, #93c5fd 48%, #86efac 72%, #fde047 100%)",
          boxShadow: "0 2px 10px -2px rgba(167,139,250,0.55)",
        }}
      />
    </div>
  );
}

// ===========================================================================
// SectionHeader
// ===========================================================================

// The three game-section headings, in winter tones: frost-to-ice, aurora
// violet, and a cool mint. Kept as a small palette object rather than three
// inline strings so the set can be retuned in one place and so the eyebrow
// chips (which need a solid accent, not a gradient) stay visibly related.
const SECTION_ACCENTS = {
  frost: "linear-gradient(135deg, #a5f3fc 0%, #e0f2fe 100%)",
  aurora: "linear-gradient(135deg, #c4b5fd 0%, #a5f3fc 100%)",
  pine: "linear-gradient(135deg, #a7f3d0 0%, #bae6fd 100%)",
};

// `reduceMotion` is deliberately not a prop any more: the icon bobs are CSS
// keyframes, and index.css freezes `animate-[...]` under reduced-motion
// centrally. Keeping a React prop for it would mean the caller still has to
// thread it through for no effect.
function SectionHeader({ icon, eyebrow, title, accent, icon2 }) {
  return (
    <div className="mb-5 sm:mb-8 md:mb-10 flex flex-col items-center gap-1.5 sm:gap-2 text-center">
      {eyebrow && (
        <motion.span
          initial={{ opacity: 0, y: -8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="inline-flex items-center gap-1 sm:gap-2 rounded-full px-3 py-0.5 sm:px-4 sm:py-1.5 text-[10px] sm:text-xs font-black tracking-[0.18em] sm:tracking-[0.22em] uppercase shadow-sm sm:shadow-md ring-2 ring-white/70"
          style={{ fontFamily: FONT, color: "#1e1b4b", background: accent }}
        >
          <span className="text-xs sm:text-sm"><Icon name={icon2 || "sparkle"} size="1em" /></span>
          {eyebrow}
        </motion.span>
      )}
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className="flex items-center gap-2 sm:gap-3 md:gap-4"
      >
        {/* CSS keyframe, not a Framer loop: this is a permanent bob on a title
            that is on screen for the whole page, and a CSS animation runs on
            the compositor instead of ticking the main thread every frame.
            Already frozen under `prefers-reduced-motion` by index.css. */}
        <span
          className="text-2xl sm:text-3xl md:text-4xl drop-shadow-sm sm:drop-shadow-md animate-[bh-bob_4.5s_ease-in-out_infinite]"
          style={{ color: "#ff4fa3" }}
        >
          <Icon name={icon} size="1em" />
        </span>
        <h2
          className="text-balance text-xl sm:text-2xl md:text-3xl lg:text-4xl leading-tight tracking-tight"
          style={{
            fontFamily: FONT,
            color: TEXT_DARK,
            fontWeight: 900,
            background: accent,
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}
        >
          {title}
        </h2>
        <span
          className="text-2xl sm:text-3xl md:text-4xl drop-shadow-sm sm:drop-shadow-md animate-[bh-bob_5s_ease-in-out_infinite] [animation-delay:0.3s]"
          style={{ color: "#22d3ee" }}
        >
          <Icon name={icon} size="1em" />
        </span>
      </motion.div>
      <Divider />
    </div>
  );
}

// ===========================================================================
// PlayerName — big bold name (enlarged)
// ===========================================================================

// ---------------------------------------------------------------------------
// LoveButton — a private, romantic doorway shown on the home page ONLY to Siti.
//
// A small round heart button sitting beside "Send feedback". It leads to the
// unlisted /4yearsoflove keepsake (see that folder), which is the only place
// that URL is reachable from — and only once she is signed in.
//
// THREE PRESSES TO OPEN, on purpose: a single tap on a stray heart would be too
// easy to hit by accident in front of a class, and the extra presses make it a
// deliberate little ritual. Each press animates (heart pulses, sparks fly out,
// the ring fills one notch); the third press navigates.
//
// The counter lives in local state, not storage: it is a gesture, not data that
// must survive a reload, and resetting it keeps the surprise a surprise.
// ---------------------------------------------------------------------------
const LOVE_PRESSES_TO_OPEN = 3;

function LoveButton({ reduceMotion }) {
  const navigate = useNavigate();
  const [presses, setPresses] = useState(0);
  const [leaving, setLeaving] = useState(false);

  const handlePress = () => {
    if (leaving) return;
    const next = presses + 1;

    if (next >= LOVE_PRESSES_TO_OPEN) {
      setPresses(next);
      // Let the final burst play before routing, so the tap feels answered
      // rather than instant. Reduced-motion users go straight through.
      setLeaving(true);
      if (reduceMotion) {
        navigate("/4yearsoflove");
        return;
      }
      window.setTimeout(() => navigate("/4yearsoflove"), 420);
      return;
    }
    setPresses(next);
  };

  // How "full" the ring around the button looks: one notch per press, so the
  // gesture visibly counts up toward the reveal.
  const progress = Math.min(presses / LOVE_PRESSES_TO_OPEN, 1);
  const remaining = LOVE_PRESSES_TO_OPEN - presses;

  return (
    <motion.button
      type="button"
      onClick={handlePress}
      aria-label={
        presses === 0
          ? "A private surprise"
          : `A private surprise — ${remaining} more ${remaining === 1 ? "press" : "presses"}`
      }
      // Big enough for a confident thumb (52px on phones), and a generous tap
      // target matters here because the gesture is the point.
      whileHover={reduceMotion ? undefined : { scale: 1.08, rotate: -4 }}
      whileTap={reduceMotion ? undefined : { scale: 0.86 }}
      animate={leaving && !reduceMotion ? { scale: [1, 1.25, 0.9], rotate: [0, 8, -8] } : undefined}
      transition={{ type: "spring", stiffness: 340, damping: 18 }}
      className="relative flex h-13 w-13 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-full border-[3px] border-white/80 shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-pink-300/70"
      style={{
        fontFamily: FONT,
        background: "linear-gradient(135deg, #fbcfe8 0%, #f472b6 55%, #e879f9 100%)",
        color: "#831843",
        boxShadow: "0 14px 34px -10px rgba(236,72,153,0.75)",
        // 52px on the smallest screens — a comfortable target beside the
        // (text) feedback button without competing with it.
        height: "clamp(3rem, 12vw, 3.5rem)",
        width: "clamp(3rem, 12vw, 3.5rem)",
      }}
    >
      {/* Progress ring: a conic sweep that fills one third per press. Purely
          decorative, so it is hidden from assistive tech — the aria-label
          carries the count instead. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[-3px] rounded-full transition-opacity duration-300"
        style={{
          background: `conic-gradient(#be185d ${progress * 360}deg, transparent ${progress * 360}deg)`,
          opacity: presses > 0 ? 1 : 0,
          WebkitMask:
            "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))",
          mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))",
        }}
      />

      {/* The heart itself. It beats gently, then jumps on each press because
          `key` changes with the count, remounting the animation. */}
      <motion.span
        key={presses}
        aria-hidden="true"
        // The resting heartbeat is a CSS keyframe (an infinite Framer loop for a
        // button that just sits there); the per-press jump stays one-shot Framer.
        className={cn(
          "relative flex items-center justify-center text-xl sm:text-2xl",
          presses === 0 && !reduceMotion && "animate-[bh-heartbeat_1.9s_ease-in-out_infinite]"
        )}
        initial={reduceMotion || presses === 0 ? false : { scale: 1 }}
        animate={reduceMotion || presses === 0 ? undefined : { scale: [1, 1.45, 1] }}
        transition={{ duration: 0.42, ease: "easeOut" }}
        style={{ color: "#831843" }}
      >
        <Icon name="heart" size="1em" />
      </motion.span>

      {/* Little sparks on each press — one per press, fanning upward. Skipped
          entirely for reduced-motion users rather than just shortened. */}
      {!reduceMotion && presses > 0 && !leaving && (
        <motion.span
          key={`spark-${presses}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          initial={{ opacity: 0.9 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
        >
          {[-1, 0, 1].map((dir) => (
            <motion.span
              key={dir}
              className="absolute left-1/2 top-1/2 text-[10px]"
              initial={{ x: "-50%", y: "-50%", scale: 0.6 }}
              animate={{ x: `calc(-50% + ${dir * 22}px)`, y: "-140%", scale: 1 }}
              transition={{ duration: 0.55, ease: "easeOut" }}
              style={{ color: "#f9a8d4" }}
            >
              <Icon name="sparkle" size="1em" />
            </motion.span>
          ))}
        </motion.span>
      )}
    </motion.button>
  );
}

function PlayerName({ playerName, roleLabel, roleIcon, action }) {
  const greeting = useTimeGreeting();
  const nameRef = useRef(null);
  const [truncated, setTruncated] = useState(false);

  // The name is gradient-clipped text (background-clip:text + a transparent
  // fill), which makes the browser's built-in text-overflow ellipsis invisible.
  // So we measure overflow ourselves and draw a real "…" at the cut point.
  useEffect(() => {
    const el = nameRef.current;
    if (!el) return undefined;
    const update = () => setTruncated(el.scrollWidth > el.clientWidth + 1);
    update();
    // ResizeObserver already fires on window resizes that change the name's
    // box, so a separate window "resize" listener only ran the same measurement
    // twice per resize frame.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [playerName]);

  const nameStyle = {
    fontFamily: FONT,
    fontWeight: 900,
    background: "linear-gradient(135deg, #a7f3d0 0%, #67e8f9 25%, #f9a8d4 50%, #c4b5fd 75%, #fde68a 100%)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
    backgroundClip: "text",
    filter: "drop-shadow(0 1px 4px rgba(167,139,250,0.45))",
  };

  return (
    <div className="flex min-w-0 flex-col text-left">
      {/* Greeting — its own top section */}
      <span
        className="mb-1.5 self-start text-left inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] sm:text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.18em] shadow-sm sm:shadow-md ring-1 sm:ring-2 ring-white/70"
        style={{
          background: "linear-gradient(135deg, rgba(34,211,238,0.3) 0%, rgba(244,114,182,0.3) 100%)",
          color: "#a5f3fc",
        }}
      >
        {greeting}
        {roleLabel && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-white/70 px-1.5 py-px text-[9px] sm:text-[10px]" style={{ color: "#6d28d9" }}>
            <Icon name={roleIcon || "key"} size="0.9em" />
            {roleLabel}
          </span>
        )}
      </span>

      {/* Name + Switch on one row — name left, Switch pushed to the opposite
          end; if the name overflows we draw a real "…" at the cut point. */}
      <div className="flex w-full min-w-0 items-center justify-between gap-3 text-left">
        <div className="relative min-w-0 flex-1">
          <span
            ref={nameRef}
            className="block truncate text-left text-xl sm:text-3xl md:text-4xl leading-none font-black"
            style={nameStyle}
          >
            {playerName}
          </span>
          {truncated && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 text-left text-xl sm:text-3xl md:text-4xl leading-none font-black"
              style={nameStyle}
            >
              …
            </span>
          )}
        </div>
        {action && <span className="shrink-0">{action}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SwitchPlayerButton — far-right, responsive (icon + full text on sm+)
// ---------------------------------------------------------------------------
function SwitchPlayerButton({ onReset }) {
  return (
    <motion.button
      type="button"
      onClick={async () => {
        // Guard against an accidental tap mid-play — switching signs the user out.
        const ok = await confirmDialog({
          title: "Switch player?",
          message: "You'll be signed out and asked to enter a code again.",
          confirmLabel: "Switch player",
          cancelLabel: "Stay",
          danger: true,
          icon: "🔄",
        });
        if (ok) onReset();
      }}
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.96 }}
      className="flex shrink-0 items-center gap-1 sm:gap-2 rounded-full px-3 py-1.5 sm:px-5 sm:py-2.5 text-[10px] sm:text-sm font-black text-white shadow-md sm:shadow-lg ring-2 sm:ring-4 ring-white/70"
      style={{
        fontFamily: FONT,
        fontWeight: 800,
        background: "linear-gradient(135deg, #9b51e0 0%, #6d28d9 50%, #2563eb 100%)",
      }}
    >
      <Icon name="switch" size="1.1em" />
      <span className="hidden sm:inline">Switch Player</span>
      <span className="sm:hidden">Switch</span>
    </motion.button>
  );
}

// ===========================================================================
// FloatingDecor — background vector shapes (no emoji)
// ===========================================================================

function FloatingDecor() {
  // Positioned `absolute` inside the full-height page shell (not `fixed`
  // to the viewport), so these shapes scroll naturally with the content —
  // spread across the ENTIRE page instead of just the first screenful.
  // Colour comes entirely from PAGE_BACKGROUND now (a single coordinated
  // system); this layer only adds small figurative icon accents on top,
  // so the two don't compete or fall out of sync with each other.
  //
  // Content is winter: snowflakes, pines, crystals and one small snowman.
  // The old set (balloons, rainbows, planets, amber stars) was a summery
  // confetti that read as a different theme entirely, so it went. Counts and
  // positions are unchanged, and every glyph is still a vector `Icon` drawn in
  // a single icy hue per slot — no per-frame work, no images.
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden -z-0 select-none">
      <span className="absolute left-[7%] top-[9%] text-2xl sm:text-4xl md:text-5xl opacity-60 text-white animate-[bh-bob_10s_ease-in-out_infinite]">
        <Icon name="snowman" size="1em" />
      </span>
      <span className="absolute right-[9%] top-[17%] text-2xl sm:text-3xl md:text-4xl opacity-90 text-cyan-100 animate-[bh-spin-bob_9s_ease-in-out_infinite]">
        <Icon name="snowflake" size="1em" />
      </span>
      <span className="absolute left-[11%] top-[27%] text-2xl sm:text-3xl md:text-4xl opacity-85 text-sky-200 animate-[bh-twinkle-bob_7s_ease-in-out_infinite]">
        <Icon name="sparkle" size="1em" />
      </span>
      <span className="absolute right-[7%] top-[37%] text-3xl sm:text-4xl md:text-5xl opacity-80 text-emerald-200 animate-[bh-sway_10s_ease-in-out_infinite]">
        <Icon name="tree" size="1em" />
      </span>
      <span className="absolute left-[9%] top-[63%] text-2xl sm:text-3xl md:text-4xl opacity-80 text-cyan-200 animate-[bh-twinkle-bob_8s_ease-in-out_infinite] [animation-delay:-3s]">
        <Icon name="snowflake" size="1em" />
      </span>
      <span className="absolute right-[10%] top-[82%] text-2xl sm:text-3xl md:text-4xl opacity-80 text-sky-100 animate-[bh-sway_11s_ease-in-out_infinite] [animation-delay:-4s]">
        <Icon name="sparkle" size="1em" />
      </span>

      <div className="hidden sm:block">
        <span className="absolute right-[14%] top-[47%] text-3xl md:text-4xl opacity-55 text-white animate-[bh-bob_12s_ease-in-out_infinite] [animation-delay:-5s]">
          <Icon name="snowman" size="1em" />
        </span>
        <span className="absolute left-[14%] top-[52%] text-2xl md:text-3xl opacity-85 text-indigo-100 animate-[bh-spin-bob-rev_10s_ease-in-out_infinite] [animation-delay:-2s]">
          <Icon name="snowflake" size="1em" />
        </span>
        <div className="absolute right-[22%] top-[71%] text-4xl md:text-5xl opacity-80 text-teal-200 animate-[bh-rock_10s_ease-in-out_infinite]">
          <Icon name="tree" size="1em" />
        </div>
        <span className="absolute left-[22%] top-[87%] text-3xl md:text-4xl opacity-75 text-sky-200 animate-[bh-spin-slow_60s_linear_infinite]">
          <Icon name="snowflake" size="1em" />
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AuroraRibbons — three slow light ribbons drifting behind the content.
//
// Same rationale as FloatingDecor: `absolute` on the page shell so they scroll
// with the page, and pure CSS keyframes so the motion runs on the compositor
// instead of the JS thread.
//
// Deliberately NO blur filter. A `blur-3xl` glow layer this large forces the
// browser to keep a full-screen offscreen buffer per ribbon, which is the exact
// cost this page avoids elsewhere; soft radial-gradient stops read the same and
// cost nothing. The keyframes only touch transform/opacity, so the rasterised
// gradient is never rebuilt. Skipped entirely on low-power devices by the caller.
//
// No `opacity-*` utility on these: the keyframes animate opacity themselves and
// would win anyway. Restraint lives in the gradient alphas so the ribbons stay
// a wash behind the cards rather than a bright blob over them.
// ---------------------------------------------------------------------------
const AURORA_RIBBONS = [
  {
    className:
      "absolute -left-[18%] top-[2%] h-[46vh] w-[74vw] animate-[bh-aurora-a_18s_ease-in-out_infinite]",
    background:
      "radial-gradient(closest-side, rgba(94,234,212,0.34) 0%, rgba(56,189,248,0.18) 45%, rgba(56,189,248,0) 100%)",
  },
  {
    className:
      "absolute -right-[22%] top-[30%] h-[50vh] w-[76vw] animate-[bh-aurora-b_22s_ease-in-out_infinite]",
    background:
      "radial-gradient(closest-side, rgba(167,139,250,0.3) 0%, rgba(129,140,248,0.16) 45%, rgba(129,140,248,0) 100%)",
  },
  {
    className:
      "absolute left-[2%] top-[68%] h-[44vh] w-[70vw] animate-[bh-aurora-a_26s_ease-in-out_infinite]",
    background:
      "radial-gradient(closest-side, rgba(52,211,153,0.24) 0%, rgba(186,230,253,0.14) 45%, rgba(186,230,253,0) 100%)",
  },
];

function AuroraRibbons() {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {AURORA_RIBBONS.map((ribbon) => (
        <div
          key={ribbon.className}
          className={ribbon.className}
          style={{ background: ribbon.background }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// SnowGround — a static snow drift along the very bottom of the page.
//
// Pure SVG, drawn once, no animation: the falling flakes are already canvas
// work, so the ground stays a cheap painted shape that never repaints.
// ---------------------------------------------------------------------------
function SnowGround() {
  return (
    <div className="pointer-events-none relative z-10 w-full select-none" aria-hidden="true">
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="block h-16 w-full sm:h-24 md:h-28"
        focusable="false"
      >
        {/* Two overlapping ridges of different tone so the drift reads as snow
            banked at different depths rather than one flat cut-out. */}
        <path
          d="M0 96 C 150 64, 300 118, 460 104 C 620 90, 760 40, 920 58 C 1080 76, 1230 122, 1440 86 L1440 160 L0 160 Z"
          fill="rgba(255,255,255,0.18)"
        />
        <path
          d="M0 126 C 180 100, 330 142, 520 130 C 730 116, 880 82, 1050 102 C 1200 120, 1330 146, 1440 124 L1440 160 L0 160 Z"
          fill="rgba(255,255,255,0.32)"
        />
        <path
          d="M0 146 C 220 132, 420 158, 660 150 C 900 142, 1120 118, 1440 144 L1440 160 L0 160 Z"
          fill="rgba(255,255,255,0.5)"
        />
      </svg>
    </div>
  );
}

// ===========================================================================
// PreviousGamesSection — the OPTIONAL second list.
//
// Deliberately NOT a toggle that swaps the main grid out. The main list is the
// page: a child must always land on the current games, and an extra shelf must
// never hide or rearrange them. So this renders BELOW the main games as a
// collapsed drawer that expands into its own grid.
//
// Collapsed by default and mounted lazily (the grid only exists while open), so
// a class that uses the feature costs one button of scroll and a class that
// doesn't costs nothing at all — no section, no fetch, no extra cards.
// ===========================================================================
function PreviousGamesSection({ games, progressByGame, isTeacher, onOpen, reduceMotion }) {
  const [open, setOpen] = useState(false);
  const panelId = "previous-games-panel";

  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ type: "spring", stiffness: 240, damping: 22 }}
      className="relative z-10 px-3 pb-14 sm:px-6 sm:pb-20 md:pb-24"
      style={{ fontFamily: FONT }}
    >
      <div className="mx-auto w-full max-w-6xl">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="bh-panel group flex w-full items-center justify-center gap-2 rounded-full border-2 border-sky-100/30 px-4 py-3 text-xs font-black text-white shadow-lg transition hover:border-white/40 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/70 sm:gap-3 sm:px-6 sm:py-4 sm:text-base"
          style={GLASS_STYLE}
        >
          <span className="text-base text-sky-200 sm:text-xl" aria-hidden="true">
            <Icon name="trophy" size="1em" />
          </span>
          <span>Previous Games</span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] sm:text-xs">
            {games.length}
          </span>
          {/* A chevron rather than the word "show/hide": the state is the
              direction, which reads the same in any language. */}
          <motion.span
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="text-sm text-white/80 sm:text-base"
            aria-hidden="true"
          >
            ▾
          </motion.span>
        </button>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id={panelId}
              key="previous-games-panel"
              // Fades and slides in rather than growing from height:0. A height
              // animation requires `overflow-hidden`, which clipped each card's
              // outer glow, drop shadow and hover lift at the panel's bottom and
              // side edges. There is nothing to collapse here anyway — the panel
              // is unmounted on close — so a transform/opacity transition gives
              // the same "unfold" feel without ever cropping the cards.
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            >
              <p className="mt-3 text-center text-[11px] font-semibold sm:text-sm" style={{ color: TEXT_SOFT }}>
                Older games your teacher kept for you. Pick any one to play again!
              </p>

              {/* pb-3 leaves room for the last row's shadow/glow inside the
                  section's own padding, so nothing is cut at the bottom. */}
              <div className="mt-4 grid grid-cols-1 gap-4 pb-3 sm:gap-6 sm:pb-4 md:gap-7 sm:grid-cols-2 lg:grid-cols-3 xl:gap-8">
                {games.map((game, i) => (
                  <GameCard
                    key={game.key}
                    game={game}
                    index={i}
                    progress={progressByGame[game.progressKey]}
                    isTeacher={isTeacher}
                    onOpen={onOpen}
                    reduceMotion={reduceMotion}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}

function BetaHomeContent() {
  const navigate = useNavigate();
  const playerName = usePlayerStore((s) => s.playerName);
  const classId = usePlayerStore((s) => s.classId);
  const isTeacher = usePlayerStore((s) => s.isTeacher);
  const isAdmin = usePlayerStore((s) => s.isAdmin);
  // The install button is a fixed top-right bar (see PwaBadges.jsx). It shares
  // the teacher bar's line, so the hero must reserve the same top offset for it
  // even when the teacher bar is not rendered — otherwise a non-teacher's
  // "Install app" would sit on top of the header card.
  const showInstall = useInstallOffer();
  // Decorative only — skipped on low-power devices (see index.css / pwa.js).
  const lowPower = useLowPower();
  const resetPlayer = usePlayerStore((s) => s.resetPlayer);
  const reduceMotion = useReducedMotion();

  const [progressByGame, setProgressByGame] = useState({});
  const [loadingTo, setLoadingTo] = useState(null);
  // Shows a full-screen loader immediately when the (lazy, cold) teacher
  // panel is first opened so the few-second jump never feels like a hang.
  const [controlsLoading, setControlsLoading] = useState(false);

  const gameAccessLoaded = useGameAccessStore((s) => s.loaded);
  const gameAccessLoadedClassId = useGameAccessStore((s) => s.loadedClassId);
  const gameAccessError = useGameAccessStore((s) => s.error);
  const fetchGameAccess = useGameAccessStore((s) => s.fetchGameAccess);
  const gameAccessReady = gameAccessLoaded && gameAccessLoadedClassId === classId;

  const unlocked = useGameAccessStore((s) => s.unlocked);

  // The class's games already split into the two shelves. Admin has no class,
  // so its synthetic catalogue below is treated as an all-main list.
  const { mainGames, previousGames: storePreviousGames } = useGameLists();

  // Admins aren't bound to a class, so they see the whole PUBLISHED catalog
  // (every game playable) and the app must not block on per-class game-access
  // loading.
  //
  // PUBLISHED_GAMES, not GAME_CATALOG: this grid is a kid-facing surface, and an
  // unpublished (`preview`) game must not appear on it even for an admin. An
  // admin reaches those from the Catalogue's Preview folder, which is the one
  // place they are meant to be launched from.
  const adminCatalogGames = useMemo(
    () =>
      PUBLISHED_GAMES.map((game, index) => ({
        ...game,
        unlocked: true,
        shiny: false,
        order: index,
      })),
    []
  );
  // The main grid is ALWAYS the main list — never swapped out for another
  // shelf. Previous games get their own optional section further down.
  const sourceGames = isAdmin ? adminCatalogGames : mainGames;
  const accessReady = isAdmin || gameAccessReady;

  // Every game the viewer can open across BOTH shelves. The surprise card picks
  // from this, so "Surprise me!" can land on a previous game too — the whole
  // point of keeping the old ones around.
  const surprisePoolSource = useMemo(
    () => (isAdmin ? adminCatalogGames : [...mainGames, ...storePreviousGames]),
    [isAdmin, adminCatalogGames, mainGames, storePreviousGames]
  );

  // How many games live on each shelf. Counted from the FULL merged arrays
  // rather than the featured/regular split further down, so a shelf whose only
  // games are featured still reports a real number.
  const mainCount = isAdmin ? adminCatalogGames.length : mainGames.length;
  const previousCount = isAdmin ? 0 : storePreviousGames.length;

  // Always revalidate on mount, rather than only when nothing is loaded.
  //
  // The store is a module-level singleton, so after a teacher edits locks or
  // adds a game in the panel and navigates back here, `gameAccessReady` is
  // STILL true from the previous load — the old guard below would therefore
  // skip the refetch and the home page would keep showing the pre-edit
  // arrangement indefinitely. Forcing the fetch keeps the existing rows on
  // screen (nothing is cleared, so there is no flash) and reconciles them the
  // moment the response lands.
  useEffect(() => {
    if (!classId) return;
    fetchGameAccess(classId, { force: true });
  }, [classId, fetchGameAccess]);

  useEffect(() => {
    let cancelled = false;
    if (!classId || !playerName) return undefined;
    fetchSummary({ classId, playerName })
      .then((rows) => {
        if (cancelled) return;
        const mine = {};
        rows.forEach((row) => {
          if (row.playerName === playerName) mine[row.game] = row;
        });
        setProgressByGame(mine);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [classId, playerName]);

  useEffect(() => {
    if (!gameAccessReady) return undefined;

    // Skipped entirely when the player is on metered/slow data or a weak
    // device. A game chunk is a few hundred KB each; warming a dozen of them
    // on a school tablet competes with the page the child is trying to look
    // at, and on Save-Data it spends a budget the user asked us to protect.
    // The cost of NOT prefetching is one cold chunk on first tap, which the
    // in-page loader already covers.
    if (lowPower) return undefined;
    const conn = typeof navigator !== "undefined" ? navigator.connection : null;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ""))) {
      return undefined;
    }

    // Warms every game this player can open. The game list lives in the
    // registry, so a new game is prefetched automatically — no edit here.
    const prefetch = () => prefetchUnlockedGames(isGameUnlockedNow, isTeacher);

    // Idle-only. The old fallback was an unconditional setTimeout(800), which
    // fired mid-load on every browser without requestIdleCallback and put the
    // prefetch in direct competition with the game icons. Where there is no
    // idle callback the prefetch is simply dropped — it is an optimisation,
    // never a requirement.
    if (typeof window === "undefined" || !("requestIdleCallback" in window)) {
      return undefined;
    }
    const id = window.requestIdleCallback(prefetch, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }, [gameAccessReady, isTeacher, unlocked, lowPower]);

  const openGame = useCallback(
    (to) => {
      setLoadingTo(to);
      requestAnimationFrame(() => {
        navigate(to);
      });
    },
    [navigate]
  );

  // Replicate Home.jsx game order: sequential numbers in the database order
  // (bonus games labelled "B"). Featured (shiny) games are pulled out into
  // their own spotlight section, which is sorted highest-number-first and so
  // intentionally does not follow the database order.
  const { featuredGames, regularGames } = useMemo(() => {
    if (!sourceGames.length) return { featuredGames: [], regularGames: [] };

    let nextGameNumber = 0;
    const numbered = sourceGames.map((game, index) => ({
      ...game,
      displayNumber: game.isBonus ? "B" : String(++nextGameNumber),
      cardGradient: CARD_GRADIENTS[index % CARD_GRADIENTS.length],
    }));

    const isFeaturedGame = (g) => g.shiny && (isTeacher || g.unlocked);
    const featured = numbered.filter(isFeaturedGame);
    const regular = numbered.filter((g) => !isFeaturedGame(g));

    // Spotlight section has its own ordering (highest number first, bonus last).
    const sortValue = (g) => (g.isBonus ? 0 : parseInt(g.key, 10) || 0);
    featured.sort((a, b) => sortValue(b) - sortValue(a));

    return { featuredGames: featured, regularGames: regular };
  }, [sourceGames, isTeacher]);

  // Every game the current viewer could actually open, across BOTH shelves —
  // used by the surprise card so it only ever offers unlocked games (or all
  // games for a teacher), and so a previous game can be the surprise pick.
  const openGames = useMemo(
    () => surprisePoolSource.filter((g) => isTeacher || g.unlocked),
    [surprisePoolSource, isTeacher]
  );

  const roleLabel = isTeacher ? (isAdmin ? "Admin" : "Teacher") : null;
  const roleIcon = isAdmin ? "shield" : "key";

  // The private heart button is for the ONE teacher the /4yearsoflove page is
  // for. The name comes from that page's config, not a copy, so the button and
  // the page can never disagree about who is allowed — and the same
  // normalisation (trim, collapse spaces, lowercase) is applied here.
  //
  // `isAdmin` is included because the page's own gate grants it
  // (isTeacher || isAdmin); without this, an admin would be shown the button
  // only for the page to reject them.
  const isSiti =
    (isTeacher || isAdmin) &&
    (playerName || "")
      .toString()
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase() === GRANTED_TEACHER_NAME.toLowerCase();

  return (
    <div
      className="relative flex min-h-[100dvh] w-full flex-col overflow-hidden"
      style={{
        fontFamily: FONT,
        colorScheme: "light",
      }}
    >
      <style>{DECOR_KEYFRAMES}</style>
      {/* The Fredoka stylesheet deliberately lives in index.html, not here —
          rendering it from a component delayed the request until this lazy
          chunk had executed. See the comment in index.html. */}

      {/* Aurora backdrop locked to the VIEWPORT (`fixed`), not the page.
          The old version painted the gradient on this growing container with
          `background-size:100% 100%`, so every time the game cards mounted
          and the page got taller the whole gradient re-rasterised to the new
          height — that's the flash/jump during load. A fixed, viewport-sized
          layer never changes size, so the scene stays rock-stable while the
          content above it loads and scrolls. */}
      <div
        aria-hidden="true"
        className="bh-aurora pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage: PAGE_BACKGROUND_IMAGE,
          backgroundRepeat: PAGE_BACKGROUND_REPEAT,
          backgroundSize: PAGE_BACKGROUND_SIZE,
        }}
      />

      {/* Subtle dot pattern over the gradient for texture. `absolute`
          (not `fixed`) so it scrolls with the page — one less fixed
          layer for the browser to keep re-pinning to the viewport
          during a fast scroll. */}
      <div
        className="pointer-events-none absolute inset-0 z-0 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.35) 1.2px, transparent 1.4px), radial-gradient(rgba(255,255,255,0.28) 1.2px, transparent 1.4px), radial-gradient(rgba(186,230,253,0.4) 2px, transparent 2.2px)",
          backgroundSize: "30px 30px, 30px 30px, 90px 90px",
          backgroundPosition: "0 0, 15px 15px, 45px 30px",
        }}
      />

      {/* Ten animated SVG shapes, each with its own keyframe animation. Pure
          decoration that keeps the compositor awake, so they are not rendered
          at all on low-power devices rather than left to animate off-screen.

          AuroraRibbons is NOT gated any more: it is three static radial
          gradients whose animation only touches transform/opacity and is
          frozen under low power by index.css, so it costs one paint and gives
          the page most of its depth. Keeping it means a weak device still looks
          like the winter theme rather than a flat blue rectangle. */}
      {!lowPower && <FloatingDecor />}
      <AuroraRibbons />

      {/* Falling snow. Self-throttles: half density, 30fps, no near layer and
          no bokeh on low-power devices (see WinterSnow.jsx). */}
      <WinterSnow reduceMotion={Boolean(reduceMotion)} lowPower={lowPower} />

      {/* Visually-hidden, crawlable page summary. The visible app sits behind a
          code gate, so this gives search engines (and AI crawlers) real page
          text without changing anything a user sees. */}
      <div className="sr-only">
        <h1>EZ Wonders — free interactive numeracy games for Kindergarten</h1>
        <p>
          EZ Wonders is a free early-years maths platform for Kindergarten and
          Reception children. Students join their class and play short, playful
          games that build counting, number recognition, comparing quantities,
          number bonds (part-part-whole) and sequencing. Teachers use a class
          panel to arrange games, manage student codes and follow progress.
        </p>
      </div>

      {/* ================================================================
          TEACHER NAV BAR
          ================================================================ */}
      {isTeacher && (
        <div
          className="fixed left-0 right-0 z-50"
          style={{ fontFamily: FONT, top: 'var(--maint-banner-h, 0px)' }}
        >
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-6">
            <motion.button
              type="button"
              onClick={() => {
                setControlsLoading(true);
                requestAnimationFrame(() => navigate("/game-access"));
              }}
              // Warm the panel chunk on the way in, so the click is instant on
              // the common path (hover/focus precedes the tap). Same module
              // specifier as GameAccessPage's import(), so it is the same chunk;
              // failures are ignored and simply fall back to loading on click.
              onMouseEnter={() => import("@/pages/GameAccessPanel").catch(() => {})}
              onFocus={() => import("@/pages/GameAccessPanel").catch(() => {})}
              onTouchStart={() => import("@/pages/GameAccessPanel").catch(() => {})}
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ y: 0, scale: 0.98 }}
              className="flex items-center gap-1.5 sm:gap-2 rounded-full px-3.5 py-1.5 sm:px-5 sm:py-2.5 text-xs sm:text-base font-black text-white shadow-md sm:shadow-xl ring-2 sm:ring-4 ring-white/70"
              style={{ background: "linear-gradient(135deg, #4ade80 0%, #16a34a 50%, #0891b2 100%)", fontWeight: 800 }}
            >
              <Icon name="shield" size="1em" />
              {isAdmin ? "Admin controls" : "Teacher controls"}
            </motion.button>

          </div>
        </div>
      )}

      {/* ================================================================
          HEADER / HERO
          ================================================================ */}
      <div
        className={cn(
          "relative z-10 mx-auto w-full max-w-4xl px-3 sm:px-6",
          isTeacher || showInstall
            ? "pt-16 sm:pt-20 md:pt-24"
            : "pt-8 sm:pt-12 md:pt-14"
        )}
      >
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 24 }}
          className="bh-panel relative overflow-hidden rounded-[1.75rem] sm:rounded-[2.25rem] border-[3px] sm:border-4 border-sky-100/30 shadow-xl sm:shadow-2xl inset-shadow-2xs inset-shadow-white/40 px-4 py-4 sm:px-7 sm:py-6"
          style={GLASS_STYLE}
        >
          {/* Icy ghosted corner glyphs. Snowflake and pine rather than dice and
              puzzle so the hero belongs to the winter scene; still at very low
              opacity so they never compete with the logo. */}
          <div className="pointer-events-none absolute -top-4 -right-4 text-[4.5rem] sm:text-[7rem] opacity-[0.10] text-sky-100">
            <Icon name="snowflake" size="1em" />
          </div>
          <div className="pointer-events-none absolute -bottom-6 -left-2 text-[5rem] sm:text-[8rem] opacity-[0.09] text-sky-100">
            <Icon name="tree" size="1em" />
          </div>

          <div className="relative flex flex-row items-center gap-3 sm:gap-6 md:gap-8">
            {/* Logo */}
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, x: -14, rotate: -3 }}
              animate={{ opacity: 1, x: 0, rotate: 0 }}
              transition={{ type: "spring", stiffness: 240, damping: 22 }}
              className="relative flex-shrink-0"
            >
              {/* Logo halo: a slow aurora ring. Was a six-colour rainbow, which
                  fought the blue scene; now it cycles glacier blue → lavender
                  → aurora green, the same three families as the background.

                  No `filter: blur()` here. That was a 12px blur on a rotating
                  element, so the browser re-ran a full blur pass every frame,
                  forever, for a purely decorative glow. The soft edge comes
                  from the gradient's own stops instead, which costs nothing to
                  rotate because only the transform changes. */}
              {/* Both hero loops below are CSS keyframes now. They were two
                  infinite Framer animations on the FIRST screenful — the part of
                  the page that is on screen the whole time — each writing a
                  transform on the main thread every frame. CSS runs them on the
                  compositor. Reduced-motion users get them frozen centrally by
                  index.css (same mechanism as every other animate-[...] here). */}
              <div
                className="hidden sm:block absolute -inset-4 md:-inset-5 rounded-full opacity-35 animate-[bh-spin-slow_45s_linear_infinite]"
                style={{
                  background:
                    "radial-gradient(closest-side, rgba(103,232,249,0.55) 0%, rgba(165,180,252,0.4) 45%, rgba(167,243,208,0.22) 68%, rgba(196,181,253,0) 100%)",
                }}
              />
              <img
                src={LOGO_URL}
                alt="EZ Wonders"
                className="relative h-auto w-20 sm:w-40 md:w-48 lg:w-60 drop-shadow-xl sm:drop-shadow-2xl animate-[bh-logo-bob_3.5s_ease-in-out_infinite]"
                loading="eager"
                decoding="async"
                fetchPriority="high"
              />
            </motion.div>

            {/* Identity: greeting on its own line; name + Switch share the row below */}
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.08, type: "spring", stiffness: 240, damping: 22 }}
              className="flex-1 min-w-0"
            >
              <PlayerName
                playerName={playerName}
                roleLabel={roleLabel}
                roleIcon={roleIcon}
                action={<SwitchPlayerButton onReset={resetPlayer} />}
              />
            </motion.div>
          </div>
        </motion.div>
      </div>

      {/* ================================================================
          STUDENT WEEKLY GOALS (trophies, streak, weekly mission) — students only
          ================================================================ */}
      {!isTeacher && playerName && (
        <WeeklyGoals classId={classId} playerName={playerName} />
      )}

      {/* ================================================================
          TIMER + LEADERBOARD CARD — hidden for admins (no class, no week)
          ================================================================ */}
      {!isAdmin && (
        <div className="relative z-10 px-3 pt-6 sm:px-6 sm:pt-8 md:pt-9">
          <TimerLeaderboardCard classId={classId} playerName={playerName} />
        </div>
      )}

      {/* ================================================================
          LOADING / ERROR STATE
          ================================================================ */}
      {!accessReady && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="bh-panel relative z-10 mx-auto mb-10 mt-8 flex w-full max-w-lg flex-col items-center gap-3 sm:gap-4 rounded-[1.75rem] sm:rounded-[2.25rem] border-[3px] sm:border-4 border-sky-100/30 px-5 py-10 sm:px-8 sm:py-14 text-center shadow-xl sm:shadow-2xl"
          style={{ fontFamily: FONT, ...GLASS_STYLE }}
        >
          <Sparkle delay={0} className="absolute top-4 left-5 sm:top-5 sm:left-6 h-4 w-4 sm:h-5 sm:w-5" />
          <Sparkle delay={0.5} className="absolute top-6 right-6 sm:top-7 sm:right-8 h-3.5 w-3.5 sm:h-4 sm:w-4" />
          {gameAccessError ? (
            <>
              <div className="text-5xl sm:text-6xl md:text-7xl text-slate-400 animate-[bh-bob_2.4s_ease-in-out_infinite]">
                <Icon name="sad" size="1em" />
              </div>
              <p className="max-w-xs text-sm sm:text-base md:text-lg font-bold" style={{ color: TEXT_SOFT }}>
                {gameAccessError}
              </p>
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.04 }}
                whileTap={{ y: 0, scale: 0.98 }}
                onClick={() => fetchGameAccess(classId)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 sm:px-7 sm:py-3 text-sm sm:text-base font-black text-white shadow-lg sm:shadow-xl ring-2 sm:ring-4 ring-white/70"
                style={{ fontFamily: FONT, fontWeight: 800, background: "linear-gradient(135deg, #9b51e0 0%, #6d28d9 50%, #2563eb 100%)" }}
              >
                <Icon name="switch" size="1em" />
                Try again
              </motion.button>
            </>
          ) : (
            <BrandLoader inline />
          )}
        </motion.div>
      )}

      {/* ================================================================
          FEATURED GAMES
          ================================================================ */}
      {accessReady && featuredGames.length > 0 && (
        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ type: "spring", stiffness: 240, damping: 22 }}
          className="relative z-10 px-3 pt-7 sm:px-6 sm:pt-10 md:pt-14 pb-6 sm:pb-10 md:pb-12"
        >
          <SectionHeader
            icon="snowflake"
            eyebrow="Spotlight"
            title="This Week's Wonders"
            accent={SECTION_ACCENTS.frost}
            icon2="sparkle"
          />

          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-4 sm:gap-6 md:gap-7 sm:grid-cols-2 lg:grid-cols-3 xl:gap-8">
            {featuredGames.map((game, i) => (
              <GameCard
                key={game.key}
                game={game}
                index={i}
                progress={progressByGame[game.progressKey]}
                isTeacher={isTeacher}
                isFeatured
                onOpen={openGame}
                reduceMotion={reduceMotion}
              />
            ))}
          </div>
        </motion.section>
      )}

      {/* ================================================================
          ALL GAMES — database order
          ================================================================ */}
      {/* The main list renders exactly as it always has. If every main game is
          featured, the spotlight above already shows them all and this grid
          would be empty, so it is skipped rather than rendered blank. */}
      {accessReady && regularGames.length > 0 && (
        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ type: "spring", stiffness: 240, damping: 22 }}
          className={
            previousCount > 0
              ? "relative z-10 px-3 pt-2 sm:px-6 sm:pt-2 pb-4 sm:pb-6"
              : "relative z-10 px-3 pt-2 sm:px-6 sm:pt-2 pb-14 sm:pb-20 md:pb-28"
          }
        >
          <SectionHeader
            icon="tree"
            eyebrow="Pick a game"
            title="All Games"
            accent={SECTION_ACCENTS.aurora}
            icon2="sparkle"
          />

          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-4 sm:gap-6 md:gap-7 sm:grid-cols-2 lg:grid-cols-3 xl:gap-8">
            {openGames.length > 0 && (
              <SurpriseCard
                games={openGames}
                onOpen={openGame}
                reduceMotion={reduceMotion}
              />
            )}
            {regularGames.map((game, i) => (
              <GameCard
                key={game.key}
                game={game}
                index={i + featuredGames.length}
                progress={progressByGame[game.progressKey]}
                isTeacher={isTeacher}
                onOpen={openGame}
                reduceMotion={reduceMotion}
              />
            ))}
          </div>
        </motion.section>
      )}

      {/* ================================================================
          PREVIOUS GAMES — an optional, collapsed section BELOW the main
          games. Never replaces or reorders anything above it.
          ================================================================ */}
      {accessReady && previousCount > 0 && (
        <PreviousGamesSection
          games={storePreviousGames}
          progressByGame={progressByGame}
          isTeacher={isTeacher}
          onOpen={openGame}
          reduceMotion={reduceMotion}
        />
      )}

      {/* Fully empty state. Gated on BOTH shelves: a class whose main list is
          empty but which still has previous games must not be told there are no
          games at all, since the section above gives access to them. */}
      {accessReady && mainCount === 0 && previousCount === 0 && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="relative z-10 flex flex-col items-center gap-3 sm:gap-4 py-14 sm:py-20 text-center px-3 sm:px-4"
          style={{ fontFamily: FONT }}
        >
          <div className="text-5xl sm:text-7xl md:text-8xl text-sky-200 animate-[bh-bob_3.5s_ease-in-out_infinite]">
            <Icon name="snowman" size="1em" />
          </div>
          <h3
            className="text-xl sm:text-2xl md:text-3xl font-black"
            style={{ fontFamily: FONT, background: "linear-gradient(135deg, #bae6fd 0%, #c4b5fd 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}
          >
            No games yet!
          </h3>
          <p className="text-sm sm:text-base font-semibold max-w-sm" style={{ color: "rgba(255,255,255,0.92)" }}>
            Your teacher will add games soon. Check back later for lots of fun!
          </p>
        </motion.div>
      )}

      {/* ================================================================
          FEEDBACK — sits directly under the games (and under the empty
          state, so there is always a way to reach us)

          The private heart button sits BESIDE it, and only for Siti: everyone
          else sees the row exactly as before, with just the feedback button
          centred. `justify-center` with a gap keeps the feedback button visually
          centred when the heart is absent, and shifts it slightly left when the
          heart appears — deliberately, so the row still reads as one group.
          ================================================================ */}
      {accessReady && (
        <div className="relative z-10 flex items-center justify-center gap-3 px-3 pb-10 sm:gap-4 sm:px-6 sm:pb-12">
          <FeedbackButton />
          {isSiti && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
            >
              <LoveButton reduceMotion={reduceMotion} />
            </motion.div>
          )}
        </div>
      )}

      {/* ================================================================
          FOOTER
          ================================================================ */}
      <footer className="relative z-10 mt-auto w-full px-3 pb-8 sm:px-6 sm:pb-12 md:pb-14 pt-2 sm:pt-4">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="bh-panel mx-auto max-w-5xl overflow-hidden rounded-[1.75rem] sm:rounded-[2.25rem] border-[3px] sm:border-4 border-sky-100/30 shadow-xl sm:shadow-2xl inset-shadow-2xs inset-shadow-white/40 px-4 py-4 sm:px-7 sm:py-6 md:px-9 md:py-8 text-center relative"
          style={GLASS_STYLE}
        >
          <div className="pointer-events-none absolute -top-4 -right-4 text-5xl sm:text-7xl opacity-[0.09] text-sky-100">
            <Icon name="snowflake" size="1em" />
          </div>
          <div className="pointer-events-none absolute -bottom-3 -left-2 text-5xl sm:text-7xl opacity-[0.08] text-sky-100">
            <Icon name="tree" size="1em" />
          </div>
          <Sparkle delay={0.2} className="absolute top-4 left-5 sm:top-5 sm:left-6 h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <Sparkle delay={0.7} className="absolute top-5 right-5 sm:top-6 sm:right-8 h-3.5 w-3.5 sm:h-4 sm:w-4" />

          <p
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-3 py-1 sm:px-4 sm:py-1.5 text-[10px] sm:text-xs font-black tracking-[0.18em] sm:tracking-[0.24em] uppercase shadow-sm sm:shadow-md ring-2 ring-white/70"
            style={{ fontFamily: FONT, color: "#fff", background: "linear-gradient(135deg, #2563eb 0%, #ff4fa3 50%, #ffca28 100%)" }}
          >
            <Icon name="sparkle" size="0.9em" />
            EZ WONDERS
            <Icon name="sparkle" size="0.9em" />
          </p>
          <p className="mt-3 sm:mt-4 text-sm sm:text-base md:text-lg font-bold" style={{ fontFamily: FONT, color: TEXT_DARK }}>
            © {new Date().getFullYear()} · Created by{" "}
            <span className="font-black" style={{ color: "#a78bfa" }}>
              Towhid Hossain
            </span>{" "}
            &{" "}
            <span className="font-black" style={{ color: "#f472b6" }}>
              Siti Soleha
            </span>
          </p>
          <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm md:text-base font-semibold" style={{ color: TEXT_SOFT }}>
            A collaborative numeracy project for joyful early learning
          </p>

          {/* Build id. Small and low-contrast on purpose — it is a diagnostic,
              not branding. Its value is what lets a teacher read a number out
              when reporting a problem, and it is what the update probe compares
              against /version.json. It changes automatically on every deploy
              (git sha + build time, see vite.config.js), so it must never be
              hand-maintained. Rendered only when a build id exists, which is
              not the case in dev. */}
          <VersionStamp />

          <ContactStrip heading="Reach out to us" className="mt-4 sm:mt-5" />
          {/* Footer flourish, in the winter family: pine, snowflake, crystal. */}
          {/* Five CSS-keyframe bobs rather than five Framer loops: this row is
              pure decoration and previously kept five main-thread animations
              alive for the entire life of the page. The staggered
              animation-delay attributes reproduce the original offsets. */}
          <div className="mt-3 sm:mt-4 flex items-center justify-center gap-2 sm:gap-3 text-xl sm:text-2xl md:text-3xl">
            <span className="text-emerald-200 animate-[bh-bob_3.5s_ease-in-out_infinite]"><Icon name="tree" size="1em" /></span>
            <span className="text-cyan-200 animate-[bh-bob_3.5s_ease-in-out_infinite] [animation-delay:0.2s]"><Icon name="snowflake" size="1em" /></span>
            <span className="text-sky-100 animate-[bh-bob_3.5s_ease-in-out_infinite] [animation-delay:0.4s]"><Icon name="snowman" size="1em" /></span>
            <span className="text-violet-200 animate-[bh-bob_3.5s_ease-in-out_infinite] [animation-delay:0.6s]"><Icon name="snowflake" size="1em" /></span>
            <span className="text-teal-200 animate-[bh-bob_3.5s_ease-in-out_infinite] [animation-delay:0.8s]"><Icon name="tree" size="1em" /></span>
          </div>
        </motion.div>
      </footer>

      {/* Snow drift along the very bottom of the page. */}
      <SnowGround />

      {/* ================================================================
          LOADING OVERLAY
          ================================================================ */}
      <AnimatePresence>
        {loadingTo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/70"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="relative overflow-hidden rounded-3xl border-4 border-sky-100/30 px-8 py-7 shadow-2xl"
              style={{
                fontFamily: FONT,
                background: PANEL_BACKGROUND,
                backdropFilter: "blur(16px)",
                WebkitBackdropFilter: "blur(16px)",
              }}
            >
              <Sparkle delay={0} className="absolute top-3 left-3 h-4 w-4" />
              <Sparkle delay={0.4} className="absolute top-4 right-5 h-4 w-4" />
              <div className="flex items-center gap-4">
                <div className="relative">
                  <span className="h-9 w-9 animate-spin rounded-full border-[4px] border-blue-400 border-t-transparent border-l-pink-400 border-b-cyan-400" />
                  <span className="absolute inset-0 flex items-center justify-center text-lg text-violet-300">
                    <Icon name="gamepad" size="1em" />
                  </span>
                </div>
                <div className="flex flex-col">
                  <p className="text-base sm:text-lg font-black" style={{ fontFamily: FONT, background: "linear-gradient(135deg, #c4b5fd 0%, #f9a8d4 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
                    Loading game…
                  </p>
                  <p className="text-xs font-semibold" style={{ color: TEXT_SOFT }}>
                    The fun is on its way!
                  </p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {controlsLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/80"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="relative overflow-hidden rounded-3xl border-4 border-sky-100/30 px-8 py-7 shadow-2xl"
              style={{
                fontFamily: FONT,
                background: PANEL_BACKGROUND,
                backdropFilter: "blur(16px)",
                WebkitBackdropFilter: "blur(16px)",
              }}
            >
              <Sparkle delay={0} className="absolute top-3 left-3 h-4 w-4" />
              <Sparkle delay={0.4} className="absolute top-4 right-5 h-4 w-4" />
              <div className="flex items-center gap-4">
                <div className="relative">
                  <span className="h-9 w-9 animate-spin rounded-full border-[4px] border-emerald-400 border-t-transparent border-l-sky-400 border-b-violet-400" />
                  <span className="absolute inset-0 flex items-center justify-center text-lg text-emerald-300">
                    <Icon name="shield" size="1em" />
                  </span>
                </div>
                <div className="flex flex-col">
                  <p className="text-base sm:text-lg font-black" style={{ fontFamily: FONT, background: "linear-gradient(135deg, #86efac 0%, #a5f3fc 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
                    Loading teacher controls…
                  </p>
                  <p className="text-xs font-semibold" style={{ color: TEXT_SOFT }}>
                    Setting everything up for you!
                  </p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ===========================================================================
// Public export
// ===========================================================================

export default function BetaHome() {
  // Read the gate's own signed-in signal so the public copy below the sign-in
  // card can disappear as soon as a session exists, and never occupy the
  // screen underneath the real home page.
  const signedIn = usePlayerStore((state) => Boolean(state.identityKind));

  return (
    <>
      <Helmet>
        <title>{"EZ Wonders | Interactive Numeracy Games for Kindergarten (K1 & K2)"}</title>
        <meta
          name="description"
          content="Free interactive numeracy games for Kindergarten children aged 4-6. Counting, comparing quantities, subitising, number bonds and number order - suits Singapore K1 and K2 classes, Reception, Pre-K and home learning."
        />
        <meta
          name="keywords"
          content="interactive numeracy games for kindergarten, kindergarten maths games Singapore, K1 K2 numeracy games, preschool number games, number bonds games, counting games for 5 year olds, subitising games, part-part-whole games, free early years maths games"
        />
      </Helmet>

      <NameGate gameLabel="EZ Wonders">
        <BetaHomeContent />
      </NameGate>

      {/* Public, crawlable copy — see PublicLanding.jsx for why it lives here. */}
      {!signedIn && <PublicLanding />}
    </>
  );
}