# AGENTS.md — EZ Wonders (Kids' numeracy game platform)

Frontend repo: Vite 8 + React 19 + Phaser 4 + Tailwind 4 + zustand 5.
Workspace root **is** the frontend. Backend is a sibling folder, `D:\K1 games project\server`,
outside this repo — see "Backend" below.

This file is the **portable** instruction surface (read natively by Kilo, Claude Code,
Codex, Cursor, OpenCode, Cline). Deep guidance lives in:

- `.roo/rules/01-repo-and-workflow.md`, `02-architecture-invariants.md`, `03-frontend-conventions.md`
  — full conventions and rationale. Read all three before a non-trivial change.
- `.roo/skills/*/SKILL.md` — 15 task skills (auth/gating, backend, tuning, new-game
  workflow, Phaser interaction, React→Phaser port, tablet perf, teacher panel, verify).
  **Load the matching skill before starting.** Do not work from memory of them.
- `docs/AGENT_HARNESS.md` — which harness to run and how it is configured.

The legacy `.roorules` file at the root is a **stale duplicate** of `.roo/rules/`.
If the two disagree, `.roo/rules/` wins.

---

## Definition of done

```
npm run lint     # 0 errors
npm run build    # passes
```

`npm test` currently fails for **every** suite in this environment for an unrelated
Vitest runner issue. That is environmental — do not "fix" unrelated code to chase it.
Trust lint + build. Report in your final message: what changed, what you verified,
what you could not verify (server, real devices), and anything the user must do.

## Non-negotiables (breaking these is a bug, not a style choice)

1. **Tunables.** Every adjustable number a game reads lives in
   `src/games/<slug>/tuning.js` — never inline in `GameScene.js` / `Game.jsx`. Prefer
   canvas fractions, group by concern, export one `TUNING` object, import nothing.
   Identity values (texture keys, the `game` slug, event names) are not tuning.
2. **Registry only.** A game = one `src/games/<slug>/` folder + one `GAME_REGISTRY`
   entry in `src/games/registry.js`. **Never** hand-add a `lazy()` import or `<Route>`
   in `main.jsx`; never edit `GAME_CATALOG`.
3. **Identity never changes.** A game's `key` / `slug` / `route` / `progressKey`.
   `logPlaySession({ game })` must equal `progressKey`.
4. **Unfinished games are named exactly `(in works)`** everywhere — meta label/title,
   `gameLabel`, on-screen heading.
5. **Gates.** New game routes: `NameGate` → `GameAccessGate` → game.
6. **One API client.** `@/api/apiClient.js` is the only source of `API_BASE`,
   `withQuery`, `fetchWithTimeout`, `requestJson`, `postJson`, `ApiError`. Never
   redeclare an origin, never roll your own timeout.
7. **Key on `classId`.** `classType` is deprecated and drives nothing. The admin's
   `classId` is `null` — class-scoped code must handle it.
8. **Auth is per-request DB validation**, not JWT/session. `isTeacher`/`isAdmin` in
   zustand are UI state only, never a security boundary. Never reintroduce a
   client-side teacher-code mirror.
9. **`playerStore` persists only `{ code, name, mode }`.** Bump persist `version`
   only to force a global re-login.
10. **Audio** goes through `@/phaser/common/audioState`. One shared mute key,
    `ezw-muted-v1`. Never a per-game mute key.
11. **Tailwind v4 has no `tailwind.config.js`.** Theme is CSS `@theme` in
    `src/app/index.css`. Never create the config file. Chrome pages use the shared
    `aura-*` theme in `src/app/aurora.css`.
12. **`manualChunks` in `vite.config.js` must be a function** (Vite 8/rolldown
    rejects the object form).
13. `__EZW_BUILD_ID__` / `__EZW_BUILD_VERSION__` must stay `readonly` globals in
    `eslint.config.js` and stay injected by `define` in `vite.config.js`. Removing
    either is the tripwire firing, not a lint bug to silence.

## Frontend conventions

- `@/` → `src/` for cross-folder imports (must agree in `vite.config.js`,
  `vitest.config.js`, `jsconfig.json`). Relative only between siblings.
- `cn()` lives in `@/ui/cn.js` — the only file importing `clsx`/`tailwind-merge`.
- Animation: `import { motion } from 'motion/react'`.
- Phaser games use Phaser's native input and `this.sound`. `@dnd-kit` is DOM-only.
- Fonts: Fredoka, loaded once in `index.html`. Never add a component-level Google
  Fonts link, never re-declare `.font-heading`/`.font-body`.
- Wrap new top-level surfaces in `ErrorBoundary` — a failed lazy chunk must not blank
  the app.
- Reuse before adding a localStorage key (`ezwonders-player`, `ezw.gameAccess.v1`,
  `ezw.systemConfig.v1`, `ezw-muted-v1`).
- Public routes must be added to `INDEXABLE_ROUTES` in `src/seo/seo.jsx` **and**
  `public/sitemap.xml`, or they are `noindex`.
- `FRONTEND .env IS COMMITTED` on purpose — it holds only the public
  `VITE_API_BASE_URL`. Do not untrack it; untracking makes production fall back to
  localhost and surfaces as a misleading CORS error.

## PWA (easy to break, hard to notice)

- The build-id probe compares the id the bundle was **compiled with** against
  `/version.json` — never adopt the served id as "my build".
- `isAutoUpdateRoute` is an **exclusion** rule, not an allow-list. Games, form
  routes and `/p/*` never auto-reload; everything else may.
- `applyUpdate()` must reload only after `controllerchange`, and the fallback must
  unregister the worker and clear shell caches first.
- `UpdateToast` / `OfflineReadyToast` were deleted on purpose. The only PWA UI is
  `OfflineBanner`, `InstallButton`, `VersionStamp`.
- `BUILD_ID` and `BUILD_VERSION` are generated at build time — **never hand-bump**.
  A stale `dist/` reports the old version after a `git pull`; run `npm run build`
  before comparing.

## Backend (`D:\K1 games project\server`, outside this repo)

Only touch it when explicitly asked, and say so in your report — it is not part of
this repo and cannot be tested from here.

- Every failure returns `{ error }` with non-2xx.
- Read game rows **only** via `getGameAccessRows()`. Any write that can change
  `unlockAt` must call `invalidateUnlockCache(classId)`. No cron; due unlocks
  resolve lazily on read.
- Express route order: `/api/game-access/order`, `/:gameKey/shiny`,
  `/:gameKey/schedule` stay **above** `/:gameKey`.
- Rate-limit only unauthenticated/abuse-prone routes (`code-lookup`,
  `teacher-login`, `student-login`, `plays`, `feedback`). Never limit authenticated
  writes — a school NAT shares one IP.
- `unlockAt: null` sorts below every Date → use `{ $ne: null, $lte: now }`.
  Never name a nested key `type`. Boot migrations idempotent, before `app.listen`.
- Reads of truth: the actual `server.js` and `server/models/*.js`. Docs drift.

## Quality gates

CI: `npm ci` → `npm audit --audit-level=high` → lint → test → build.

- Fix audit failures with `npm audit fix` (lockfile only). **Never** lower the audit
  level or add `|| true` — the auth credential lives in localStorage, so a
  vulnerable dep is an exfiltration path.
- Vitest tests pure logic only (round generators, `mergeRows`, `nextScheduledGame`,
  `formatUnlockCountdown`, device fingerprint). No DOM/E2E suite.

## Leaving things alone

`dist/`, `_sout.log`, `server/IMPLEMENTATION_PROMPT.md`, `server/SETUP.md`,
`server/logPlaySession.js` (stale unused copy), and any `_tmp_*.mjs` scratch file at
the root. Do not re-explain React/Tailwind/Express basics. If unsure a helper
exists, **read the file** — recent consolidations removed near-duplicates and
re-adding one undoes that.
