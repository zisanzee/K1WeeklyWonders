# Frontend conventions

## Imports and helpers
- `@/` alias -> `src/` for cross-folder imports; relative only between siblings. The alias must agree in `vite.config.js`, `vitest.config.js` and `jsconfig.json`.
- `cn()` lives in `@/ui/cn.js`, the only file importing `clsx` / `tailwind-merge`. Import it, never redefine it.
- Animation: `import { motion } from 'motion/react'`.
- Phaser games use Phaser's native input and `this.sound`. `@dnd-kit` is DOM-only (admin reorder). `react-confetti` is for React level-complete overlays; `use-sound` is not used in Phaser games.

## Styling
- Tailwind v4: theme lives in CSS (`@import "tailwindcss"` + `@theme` in `src/app/index.css`). There is NO `tailwind.config.js`; never create one.
- Chrome pages share the `aura-*` theme (`src/app/aurora.css`). Never hand-roll new sky/white themes.
- Fonts: Fredoka only, loaded once in `index.html`. Never add a component-level Google Fonts `<link>`, never re-declare `.font-heading` / `.font-body`, never reference Nunito.
- Wrap new top-level surfaces in an `ErrorBoundary` (a failed lazy chunk must not blank the app).
- `SwitchPlayerButton` already exists in `BetaHome.jsx`; don't add another.

## Storage and env
- localStorage keys are namespaced and shared where the concept is shared (`ezwonders-player`, `ezw.gameAccess.v1`, `ezw.systemConfig.v1`, `ezw-muted-v1`). Reuse before adding.
- Frontend `.env` IS COMMITTED and must stay committed. It holds only the public `VITE_API_BASE_URL`; untracking it makes production fall back to localhost and the browser reports a misleading CORS error. Private values go in `.env.local` or the backend host env.

## Build and platform
- `vite.config.js` `manualChunks` must be a function (Vite 8 / rolldown rejects the object form).
- `vite-plugin-pwa` is used with `manifest: false`; `public/site.webmanifest` is hand-maintained. Phaser is excluded from precache; the API is never cached.
- Public routes: add to `INDEXABLE_ROUTES` in `src/seo/seo.jsx` AND `public/sitemap.xml`, or they are `noindex`.
- Content-heavy pages keep copy/imagery in a content file. NEVER rename `teacherOnboardingContent.js` to `teacherOnboarding.js` (case-only clash with the component breaks imports on Windows/macOS).

## PWA install affordance
- The install button's rule is per PROMPT CAPABILITY, not a flat "has a prompt" (`isPromptCapableFamily`):
  - **Prompt-capable** (chromium/edge/opera/samsung/brave): show ONLY when a `beforeinstallprompt` was captured. That is the "installable AND not already installed" signal — an installed app stops firing it, so the button hides.
  - **Not prompt-capable but installable manually** (firefox, unknown/`other`): show UNCONDITIONALLY. Firefox never fires the prompt; requiring one hid its only route (reported on Firefox Android, whose menu has "Add app to Home screen").
  - **Never** (iOS non-Safari, macOS Safari, Kindle Silk): hide. iOS Safari shows it with no prompt, the only exception.
  Do NOT go back to "any Chromium browser gets a button": that showed how-to-install instructions to users who already had the app installed and were browsing in a tab.
- `related_applications` with a `platform: 'webapp'` entry must stay in `public/site.webmanifest`, and `refreshInstalledFromPlatform()` must stay called at boot. Together they are the only way to detect "already installed" from a browser TAB (`display-mode: standalone` only reports true inside the installed app).
- Supported platforms only: never on computers (laptop/PC/Chromebook — see `isTouchDeviceKind`), never on iOS non-Safari, macOS Safari or Kindle Silk.

## PWA update pipeline
- `__EZW_BUILD_ID__` MUST stay declared as a `readonly` global in `eslint.config.js`, and must stay injected by `define` in `vite.config.js`. Same value is written to `dist/version.json`. Remove the eslint global and lint fails — that is the intended tripwire, not a lint bug to silence.
- TWO build identifiers, generated automatically on every deploy, never hand-bumped:
  - **`BUILD_ID`** = `<7-char git sha>-<compact UTC build time with SECONDS>` (e.g. `d69939e-20261209T080309`). This is the UNIQUE identity the update probe compares; it is never shown to users. Seconds are required — with minute granularity a retried deploy from the same commit inside the same minute produced an identical id, and "same id" means the probe reports no update. Commit sha comes from `COMMIT_REF`/`GITHUB_SHA`/`VERCEL_GIT_COMMIT_SHA`, then `git rev-parse`, then the timestamp alone.
  - **`BUILD_VERSION`** = the readable, trackable number shown in the footer (`v. 4.500`). Derived from the git COMMIT COUNT so it increments by itself on every push. Shape is two-block so the minor part is always 3 digits and never `000`: commits 0..499 -> `4.500`..`4.999`, then every later block runs `X.001`..`X.999` and rolls over (`4.999 -> 5.001`). A commit count that is unknown (shallow CI checkout, tarball build) falls back to a time-derived number with a `+` suffix rather than printing a misleadingly low version.
  - Footer: `VersionStamp` in `BetaHome.jsx` shows `BUILD_VERSION` via `getBuildVersion()`, with `BUILD_ID` in the `title` for diagnosing an exact deploy. Do not show the raw id to users again — it is unreadable.
  - Both values are computed at BUILD time from the git commit count. So `dist/version.json` is only as fresh as the last local `npm run build`: after a `git pull` (or after committing), a stale `dist/` still reports the OLD version and looks like a bug. Run `npm run build` before comparing local against production. The dev server (`npm run dev`) is unaffected — `define` applies to serve as well, so it always shows the current commit's number.
- The build-id probe compares the id the bundle was **compiled with** against `/version.json`, never the server's id against itself. Adopting the served id as "my build" makes a stale page mistake the new build for its own and the mismatch is never seen. `/version.json` and `/boot.js` must stay `no-store` in `public/_headers`.
- `isAutoUpdateRoute` is an EXCLUSION rule: games (registry list + the 5-digit route shape + `/gameN`), `FORM_ROUTES`, and `/p/*` may never auto-reload; every other route is browsing and may. Do not turn it back into an allow-list — a single-entry allow-list is what left browsing users unable to receive updates.
- `applyUpdate()` MUST reload only after `controllerchange` (the new worker controlling the page), NOT on a fixed short timer. Reloading straight after SKIP_WAITING races activation, so the navigation is answered by the OLD worker and serves the previous `index.html` — the page looks refreshed but the version is unchanged, and the next lazy chunk 404s ("something went wrong"). If no `controllerchange` arrives, the fallback must UNREGISTER the worker and clear the shell caches before reloading, so the reload is a pure network fetch. `staleChunkRecovery.hardReload()` follows the same rule.
- There is NO confirm-and-refresh UI and NO offline-ready toast. `UpdateToast` / `OfflineReadyToast` were deleted on purpose: an update applies silently on any free-to-reload route, so a prompt duplicated it, and `onOfflineReady` fires on every install/update with nothing actionable. Do not reintroduce them. The only PWA UI is `OfflineBanner` (a real, actionable problem), `InstallButton` and `VersionStamp`.
- Updates are never verified from this environment (no deploy access). Verify by executing the exported logic (`isAutoUpdateRoute`, `shouldAutoApplyUpdate`) and inspecting the built artefacts: `dist/version.json` id matching the bundle, `no-store` headers, and the 6-entry precache.

## Quality gates
- Vitest tests pure logic only (round generators, `mergeRows`, `nextScheduledGame`, `formatUnlockCountdown`, device fingerprint). No DOM/E2E suite.
- CI runs `npm ci` -> `npm audit --audit-level=high` -> lint -> test -> build; all must pass. Fix audit failures with `npm audit fix` (lockfile only). NEVER lower the audit level or add `|| true`: the auth credential lives in localStorage, so a vulnerable dependency is an exfiltration path.
