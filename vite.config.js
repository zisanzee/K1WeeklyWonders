import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

// ---------------------------------------------------------------------------
// THE SERVICE WORKER IS DELIBERATELY MINIMAL — read before expanding it.
//
// `vite-plugin-pwa` once precached the WHOLE build: 65 files / ~3.0 MB,
// downloaded eagerly on every install *and update*. That included things most
// visitors never touch — the jsPDF/html2canvas badge exporter (447 KB chunk +
// 613 KB of deps), Phaser (1.4 MB), the background music (388 KB) and the
// brand logos (187 KB). A hard reload triggers the update check, so the browser
// re-downloaded all of it every time: the "loads super slow on Ctrl+Shift+R"
// symptom.
//
// It also caused a worse, intermittent failure. A worker precaching a
// build-specific `index-<hash>.js` keeps serving that filename from its cache.
// When a new deploy replaced it, devices that still had the old worker went
// into a state where the shell could not boot — a permanent loading screen that
// clearing the browser cache did NOT fix, because the worker and its caches are
// a separate store that survives it. Only unregistering the worker rescued
// those devices.
//
// The fix is NOT "no worker" (that costs installability and offline). It is a
// worker that precaches ONLY the app shell and caches everything else on first
// real use:
//   - precache = index.html + the entry JS/CSS + the two vendor chunks the
//     entry imports synchronously (react, rolldown-runtime). Nothing else.
//   - Phaser, the games, the badge exporter and the audio are runtime-cached
//     (CacheFirst) so the SECOND play is instant but nobody downloads them up
//     front. A classroom that never opens a game never downloads a game.
//   - registerType 'autoUpdate' so a new worker ACTIVATES ITSELF. It used to be
//     'prompt', which deadlocked real phones: a device running an old build has
//     old JS that can never send the skipWaiting message, so the worker waited
//     for ever and the stale precached shell was served indefinitely. The reload
//     decision now lives entirely in src/pwa.js, which refuses to reload while a
//     game, a modal or a text field is in progress.
//   - NO API is ever cached. Auth hydrate and maintenance polling are live
//     reads; a cached auth/maintenance response would sign a student into a
//     stale class or hide a live maintenance lockout.
//
// The glob below is deliberately exhaustive rather than a bare `**/*` with
// ignores: an allow-list cannot silently start precaching a new heavy chunk the
// way a deny-list can. If you add a synchronously-imported vendor chunk to the
// entry, add its glob here or offline boot will break.
//
// `public/sw.js` (the old self-destructing kill switch) was REMOVED, because
// the generated worker now owns that exact path. `cleanupOutdatedCaches` makes
// the transition safe for devices that still carry the retired worker: on first
// activation the new worker deletes every stale workbox cache it finds.
//
// The generated worker must NOT reload the page itself. A reload triggered from
// inside a worker lifecycle event reconstructs the page, so any "already
// reloaded" guard resets and the page can reload forever. src/pwa.js does the
// reload, from the page, behind a cooldown guard (AUTO_UPDATE_KEY).
// ---------------------------------------------------------------------------
// Writes `dist/version.json` with a unique id for this build.
//
// WHY: the service worker is the thing that can go stale, so asking IT whether
// an update exists can only ever answer "maybe". This file is fetched with
// `cache: 'no-store'` straight from the network (it matches no Workbox route),
// so it is an authoritative "what is currently deployed?" answer. The app
// compares it against the id it loaded and reloads when they differ.
//
// It is tiny, and `/version.json` is served `no-store` (see public/_headers) so
// neither the browser nor any intermediary can pin it.
// A build id that changes AUTOMATICALLY on every deploy — there is nothing to
// bump by hand. `vite build` runs on every push to GitHub (Netlify), so this is
// evaluated at the start of each of those builds.
//
// TWO values come out of this:
//
//   1. VERSION — a short, readable, human-trackable number like `4.500`.
//      Derived from the git commit count, so it increments BY ITSELF on every
//      push with nothing to bump. Each commit = exactly one step up:
//
//        commits   0..499  ->  4.500 .. 4.999   (500 values)
//        commits 500..1498 ->  5.001 .. 5.999   (999 values)
//        commits1499..2497 ->  6.001 .. 6.999
//        ... and so on for ever
//
//      The minor part is always THREE digits and never `000`, so the sequence
//      reads 4.500, 4.501 ... 4.999, 5.001, 5.002 ... exactly as asked. It only
//      ever goes UP, because the commit count only goes up — that is what makes
//      it trackable.
//
//   2. BUILD_ID — the existing `<sha>-<UTC timestamp>` string. Still needed,
//      because VERSION alone is not unique per deploy: two deploys from the same
//      commit share a version, and the update probe treats "same id" as "nothing
//      changed", so such a deploy would never reach anyone. BUILD_ID stays as the
//      precise identity; VERSION is purely for humans to read and track.
//
// Both are best-effort. Netlify/Vercel/GitHub expose the commit; git is tried
// directly for local builds; with no git at all, VERSION falls back to a
// timestamp-derived number that still increases.
function gitCommitCount() {
  // `git rev-list --count` counts COMMITS, which is what increments on a push.
  // CI checkouts can be shallow, where the count would be wrong-but-lower, so a
  // shallow repo is treated as unknown rather than trusted.
  try {
    const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    if (shallow === 'true') return null;
    const count = Number(
      execFileSync('git', ['rev-list', '--count', 'HEAD'], {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim()
    );
    return Number.isFinite(count) && count > 0 ? count : null;
  } catch {
    return null;
  }
}

// Builds the readable version. Pure so it can be reasoned about (and tested)
// without git: it is just arithmetic on a commit count.
//
// Two-block shape, so the minor part is always 3 digits and never `000`:
//   - the FIRST block runs 4.500 .. 4.999 (500 values);
//   - every block after that runs X.001 .. X.999 (999 values), then rolls to
//     (X+1).001 — which is the "4.999 -> 5.001" step that was asked for.
function versionFromCommits(commits) {
  const n = Math.max(0, Math.floor(commits) || 0);
  if (n < 500) return `4.${500 + n}`;
  const rest = n - 500;
  const major = 5 + Math.floor(rest / 999);
  const minor = (rest % 999) + 1;
  return `${major}.${String(minor).padStart(3, '0')}`;
}
function shortSha() {
  const fromHost =
    process.env.COMMIT_REF || // Netlify
    process.env.GITHUB_SHA || // GitHub Actions
    process.env.CI_COMMIT_SHA || // GitLab
    process.env.VERCEL_GIT_COMMIT_SHA || // Vercel
    '';
  if (fromHost) return fromHost.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

function compactUtc(date = new Date()) {
  // 2026-12-09T08:03:41.123Z -> 20261209T080341  (seconds included)
  //
  // SECONDS MATTER. With minute granularity, two builds from the same commit
  // inside the same minute (a retried or manually re-triggered deploy) produced
  // the SAME id — and the update probe treats "same id" as "nothing changed", so
  // that deploy would never reach anyone. Seconds make a collision require two
  // builds in the same second, which cannot happen sequentially.
  return date.toISOString().replace(/[-:]/g, '').slice(0, 15);
}

// ONE id, computed once at config load, used BOTH as a compile-time constant in
// the bundle and as the contents of dist/version.json. They MUST be the same
// value: the running page compares the id it was BUILT with against the id the
// SERVER is currently serving, and a difference means "a deploy landed".
//
// If the id were only written to the file, a stale page would read the new id on
// its first probe and mistake it for its own build — the mismatch would never be
// detected. That is why it is injected into the bundle rather than discovered.
const BUILD_TIME = new Date();
const BUILD_STAMP = compactUtc(BUILD_TIME);
const BUILD_SHA = shortSha();
// Precise, unique-per-deploy identity. Drives the update probe; never shown to
// users, so it only has to be correct, not pretty.
const BUILD_ID = BUILD_SHA ? `${BUILD_SHA}-${BUILD_STAMP}` : BUILD_STAMP;

const COMMIT_COUNT = gitCommitCount();
// Readable, human-trackable version (e.g. 4.500). Shown in the footer.
//
// With no git (CI without history, or a tarball build) the commit count is
// unknown. Rather than showing nothing, derive a number from the build clock:
// minutes-since-2024 in the same 500-step shape. It is not comparable with the
// git-derived numbers, so it is marked with a `+` suffix to make that obvious
// instead of silently printing a misleadingly low version like `4.000`.
const BUILD_VERSION = COMMIT_COUNT
  ? versionFromCommits(COMMIT_COUNT)
  : `${versionFromCommits(
      Math.floor((BUILD_TIME.getTime() - Date.UTC(2024, 0, 1)) / 60000)
    )}+`;

function buildVersionFile() {
  return {
    name: 'ezw-build-version',
    apply: 'build',
    // closeBundle runs after the publish directory has been written.
    closeBundle() {
      const target = fileURLToPath(new URL('./dist/version.json', import.meta.url));
      try {
        writeFileSync(
          target,
          JSON.stringify({
            // `id` is the only field the update probe reads: precise and unique
            // per deploy.
            id: BUILD_ID,
            // Purely informational / human-readable.
            version: BUILD_VERSION,
            commit: BUILD_SHA || null,
            commitCount: COMMIT_COUNT,
            builtAt: BUILD_TIME.toISOString(),
          }),
          'utf8'
        );
      } catch {
        // Never fail a deploy over a diagnostic file.
      }
    },
  };
}

export default defineConfig({
  // The build id this bundle was compiled with (see BUILD_ID above). pwa.js
  // compares it with /version.json to detect that a different build is live.
  define: {
    __EZW_BUILD_ID__: JSON.stringify(BUILD_ID),
    // The readable version the footer shows (e.g. "4.500"). Separate from the id
    // on purpose: the probe needs uniqueness, humans need trackability.
    __EZW_BUILD_VERSION__: JSON.stringify(BUILD_VERSION),
  },

  // `@` → src, so no import has to count `../` levels, and moving a file
  // between folders never breaks its imports. This is what makes the games/
  // reorganisation surgical: files are grouped by concern without any import
  // churn beyond the one-time codemod. Mirrored in vitest.config.js and
  // jsconfig.json (editor IntelliSense) — all three must agree.
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  plugins: [
    react(),
    tailwindcss(),

    // Build-id file for the SW-bypassing update probe (see src/pwa/pwa.js).
    buildVersionFile(),

    VitePWA({
      // 'autoUpdate': the generated worker calls self.skipWaiting() on install,
      // so a deployed update ACTIVATES ITSELF and claims open pages.
      //
      // THIS WAS 'prompt' AND THAT DEADLOCKED REAL DEVICES. With 'prompt', a new
      // worker installs and then waits for a message that only our page code
      // sends. Any device still running an OLD build has old JS that cannot send
      // that message, so it waited for ever: the phone kept being served the
      // stale precached index.html, which pointed at a stylesheet URL that had
      // since been broken, and refreshing changed nothing. Only Ctrl+Shift+R
      // (which bypasses the worker) recovered it.
      //
      // 'autoUpdate' fixes that at the source: the NEW worker activates itself,
      // so the next navigation is served the new shell even if the running page
      // is ancient. Nothing reloads behind the user's back — the reload decision
      // lives in src/pwa.js (onNeedReload), which refuses to reload while a game,
      // a modal or a text field is in progress and lets the next navigation pick
      // the new build up instead.
      registerType: "autoUpdate",

      // The hand-maintained public/site.webmanifest is the ONLY manifest.
      manifest: false,

      // Registration is owned by src/pwa.js (via the virtual React hook), not
      // injected as a separate <script>. One registration path, not two.
      injectRegister: null,

      workbox: {
        // --- how a deploy reaches an open tab (READ BEFORE CHANGING) ---------
        //
        // This project deploys often, so the update model matters more than the
        // caching. What happens when a push lands while someone is mid-game:
        //
        //   1. The network check fetches the new /sw.js (see the periodic
        //      registration.update() in src/pwa.js). It differs, so the new
        //      worker INSTALLS and PRECACHES the new shell, then moves to
        //      `waiting`. Nothing the user sees changes.
        //   1. The new worker installs, precaches the new shell, and calls
        //      self.skipWaiting() itself (registerType 'autoUpdate'), so it
        //      activates and clientsClaim makes it control THIS page.
        //   2. The virtual module fires onNeedReload.
        //   3. src/pwa.js decides what to do: reload now on the home grid if
        //      nothing is in progress, otherwise remember the update and let the
        //      next navigation land on the new build.
        //
        // Activating immediately does NOT yank a game out from under a child.
        // Activation only changes which worker answers the NEXT navigation/fetch;
        // the already-running page keeps its loaded JS and its runtime-cached
        // (content-hashed) chunks, which stay mutually consistent. The reload —
        // the disruptive part — is the step src/pwa.js guards.
        //
        // clientsClaim: the new worker takes over the page the moment it
        // activates, so the reload in step 3 lands on the NEW build instead of
        // waiting for a second navigation.
        clientsClaim: true,

        // Drop stale workbox precaches on activation. This is what makes
        // re-introducing a worker safe for any device still carrying the
        // retired one, AND what stops precaches accumulating across the many
        // deploys: each activation removes the previous build's precache.
        cleanupOutdatedCaches: true,

        // THE WHOLE POINT: shell only. Keep this list tiny.
        globPatterns: [
          "index.html",
          // boot.js (public/) — the page's first script: the one-time cache
          // reset and the install-prompt capture. index.html references it with
          // a plain <script src>, so if it were runtime-only a cold offline boot
          // would 404 it. Unhashed, so it is versioned by the precache revision;
          // it is small, so precaching it costs nothing.
          "boot.js",
          "assets/index-*.js",
          "assets/index-*.css",
          "assets/react-*.js",
          "assets/rolldown-runtime-*.js",
        ],

        // SPA fallback: any in-scope navigation with no network still boots the
        // shell. Cross-origin API calls never reach the worker (scope is
        // same-origin), so this cannot serve a stale API response.
        navigateFallback: "/index.html",

        runtimeCaching: [
          {
            // Every OTHER build chunk (games, Phaser, BetaHome, the badge
            // exporter). These are content-hashed, so CacheFirst is safe: the
            // URL changes whenever the bytes do. This is what makes a game that
            // has been opened once playable OFFLINE — the shell precache alone
            // cannot cover a route chunk the child has not visited yet.
            //
            // Bounded rather than unbounded so a device that plays a dozen games
            // cannot grow its cache without limit; the entries are re-fetched
            // from the network once evicted, which online is a normal request.
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: {
              cacheName: "ezw-assets",
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Phaser game art + audio (public/PhaserAssets/**). Not
            // content-hashed, so this is a bounded TTL rather than immutable.
            // CacheFirst because these bytes are stable across a session and
            // re-fetching them mid-game stutters the canvas.
            urlPattern: ({ url }) => url.pathname.startsWith("/PhaserAssets/"),
            handler: "CacheFirst",
            options: {
              cacheName: "ezw-phaser-assets",
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Per-game icon art (src/gameIcons.js). Same reasoning as above.
            urlPattern: ({ url }) => url.pathname.startsWith("/game-icons/"),
            handler: "CacheFirst",
            options: {
              cacheName: "ezw-game-icons",
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // The Google Fonts stylesheet + font files. Without this an
            // offline boot renders the fallback face and text re-flows.
            urlPattern: ({ url }) =>
              url.origin === "https://fonts.googleapis.com" ||
              url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "ezw-google-fonts",
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365, // fonts are immutable
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },

      // A stale dev worker once served an outdated module graph and masked
      // real edits. Never generate or register a worker while developing.
      devOptions: { enabled: false },
    }),
  ],

  // SPA fallback — lets direct URL access to /p/:code work in dev and
  // preview by serving index.html for any path the router handles.
  appType: "spa",

  build: {
    // Explicit, even though `false` is the production default: a future Vite
    // change must not silently turn sourcemaps on. This app is static-hosted
    // and its auth credential sits in localStorage, so publishing the original
    // source (and anything embedded in it) is needless exposure — the browser
    // must never be handed readable source for the running bundle.
    sourcemap: false,

    rollupOptions: {
      output: {
        // Split Phaser out of the entry graph. It is the single heaviest
        // dependency (~1.4MB) and is only needed once a game is opened, so
        // giving it its own content-hashed chunk keeps it out of the bundle
        // every visitor downloads and lets it stay cached across deploys.
        //
        // NOTE: this MUST be a function. Vite 8 bundles with rolldown, which
        // only supports the function form — the object form accepted by
        // Rollup throws "manualChunks is not a function" at build time.
        manualChunks(id) {
          // Paths can arrive with either separator depending on platform.
          const path = id.replace(/\\/g, "/");
          if (!path.includes("node_modules/")) return undefined;
          if (path.includes("node_modules/phaser/")) return "phaser";
          return undefined;
        },
      },
    },
  },
});
