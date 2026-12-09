// public/boot.js
//
// ---------------------------------------------------------------------------
// THIS IS THE FIRST JAVASCRIPT THE PAGE RUNS. TWO JOBS, BOTH TIME-CRITICAL.
// ---------------------------------------------------------------------------
// Loaded as a CLASSIC, SYNCHRONOUS script in <head> (see index.html) because:
//   - job 1 must happen before the app bundle reads anything from storage, and
//     before the service worker answers a stale navigation;
//   - job 2 must install its listener before Chrome can fire the event.
//
// It is a same-origin file rather than an inline <script> because the site CSP
// is `script-src 'self'` with no 'unsafe-inline' (see public/_headers).
//
// Keep it dependency-free and small: it sits on the critical path of every page.
// ---------------------------------------------------------------------------
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  // =========================================================================
  // JOB 1 — ONE-TIME FULL CACHE RESET FOR THIS RELEASE
  // =========================================================================
  // Why this exists: this release changed the build in ways an old cached copy
  // cannot survive (an empty stylesheet, a manifest served as octet-stream, a
  // worker that waited forever instead of activating). Users were stuck on
  // broken cached builds until they manually cleared site data, which is not
  // something a teacher on a school tablet can be asked to do.
  //
  // So on the first visit after this flag changes, we throw away every cache
  // that could still hold the old build and reload once onto fresh bytes.
  //
  // BUMP THIS STRING whenever a future release needs the same forced reset.
  // It is stored in localStorage, so changing it re-arms the reset exactly once
  // per device.
  var RESET_FLAG = 'ezw.boot.reset.v1';
  var RESET_VERSION = '2026-12-09-full-reload';

  // Reload-loop guard for storage that cannot hold the flag (private mode,
  // blocked storage). If we cannot record that the reset happened, we must not
  // reload a second time — a loop is far worse than one stale cache.
  var GUARD_KEY = 'ezw.boot.reset.guard';

  // localStorage keys that BELONG TO THE USER and must survive the reset.
  //   ezwonders-player      the login credential — wiping it logs out every
  //                         child in the class, mid-lesson
  //   ezw-muted-v1          their mute preference
  //   ezw.pwa.installed.v1  so an installed app is not offered install again
  // Everything else in localStorage is a CACHE of server data or a per-game
  // star file, handled explicitly below.
  var PRESERVED_PREFIXES = ['ezwonders-player', 'ezw-muted-v1', 'ezw.pwa.installed.v1'];

  // Cached copies of SERVER state. These are safe to drop: clearing them only
  // makes the next load refetch current data, which is what we want after a
  // release (unlock rows, maintenance state and the game list may all differ).
  var STALE_CACHE_KEYS = ['ezw.systemConfig.v1', 'ezw.gameAccess.v1'];

  // sessionStorage keys that are reload/update loop guards. Stale timestamps
  // here would suppress the very update logic we are trying to let run.
  var LOOP_GUARD_KEYS = ['ezw.chunk-reload-at', 'ezw.pwa.auto-update-at'];

  function readFlag() {
    try {
      return window.localStorage.getItem(RESET_FLAG);
    } catch {
      return null;
    }
  }

  function writeFlag() {
    try {
      window.localStorage.setItem(RESET_FLAG, RESET_VERSION);
      return true;
    } catch {
      return false;
    }
  }

  // True when a key belongs to the USER rather than to a cache. Enforced below,
  // so a future edit to STALE_CACHE_KEYS that accidentally names the login key
  // is refused at runtime instead of silently logging out a whole class.
  function isPreserved(key) {
    for (var i = 0; i < PRESERVED_PREFIXES.length; i++) {
      if (key.indexOf(PRESERVED_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  function clearStaleLocalKeys() {
    var cleared = 0;
    try {
      for (var i = 0; i < STALE_CACHE_KEYS.length; i++) {
        var key = STALE_CACHE_KEYS[i];
        if (isPreserved(key)) continue; // belt and braces — never wipe user state
        if (window.localStorage.getItem(key) !== null) {
          window.localStorage.removeItem(key);
          cleared++;
        }
      }
    } catch {
      /* storage unavailable — nothing to clear */
    }
    return cleared;
  }

  function clearSessionGuards() {
    try {
      for (var i = 0; i < LOOP_GUARD_KEYS.length; i++) {
        window.sessionStorage.removeItem(LOOP_GUARD_KEYS[i]);
      }
    } catch {
      /* non-fatal */
    }
  }

  // Deletes every CacheStorage entry that holds BUILD OUTPUT or downloaded
  // assets. Deliberately NOT every cache: the Workbox PRECACHE (named
  // `workbox-precache-*`) is the app shell and is version-managed by the new
  // worker, which replaces it on install and cleans old copies itself. Deleting
  // it here would leave the app with no offline shell until the next deploy.
  function clearRuntimeCaches() {
    if (!window.caches || typeof window.caches.keys !== 'function') {
      return Promise.resolve(0);
    }
    return window.caches
      .keys()
      .then(function (names) {
        // `ezw-` covers ezw-assets, ezw-phaser-assets, ezw-game-icons and
        // ezw-google-fonts — i.e. every cache this app creates at runtime.
        var targets = names.filter(function (n) {
          return n.indexOf('ezw-') === 0;
        });
        return Promise.all(
          targets.map(function (n) {
            return window.caches['delete'](n);
          })
        ).then(function () {
          return targets.length;
        });
      })
      .catch(function () {
        // A cache that cannot be deleted must not stop the boot.
        return 0;
      });
  }

  function alreadyGuardedThisSession() {
    try {
      return window.sessionStorage.getItem(GUARD_KEY) === RESET_VERSION;
    } catch {
      return false;
    }
  }

  function markGuarded() {
    try {
      window.sessionStorage.setItem(GUARD_KEY, RESET_VERSION);
    } catch {
      /* non-fatal */
    }
  }

  // Ask any installed worker to take over and check for a newer one.
  //
  // WHY: a device whose last visit predates the switch to registerType
  // 'autoUpdate' can still be running a 'prompt' worker that installed and has
  // been WAITING ever since — a waiting worker is only promoted by a message
  // from page code, and the page that could have sent it was the broken build.
  // That is the state where "no matter how many times I refresh, the broken
  // version still shows". Posting SKIP_WAITING here (and forcing an update
  // check) lets a single visit break the deadlock without clearing site data.
  function promoteWaitingWorker() {
    if (!window.navigator || !window.navigator.serviceWorker) return;
    try {
      if (window.navigator.serviceWorker.controller) {
        window.navigator.serviceWorker.controller.postMessage({
          type: 'SKIP_WAITING',
        });
      }
      window.navigator.serviceWorker
        .getRegistration()
        .then(function (reg) {
          if (!reg) return;
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          if (typeof reg.update === 'function') {
            reg.update().catch(function () {
              /* offline or throttled — the next visit retries */
            });
          }
        })
        .catch(function () {
          /* registration unavailable — non-fatal */
        });
    } catch {
      /* no service worker support; nothing to promote */
    }
  }

  function fullResetAndReload() {
    // Mark BEFORE anything async, so a failure mid-purge cannot cause a loop.
    markGuarded();
    clearSessionGuards();
    var localCleared = clearStaleLocalKeys();

    // THE RELOAD IS CONDITIONAL ON BEING ABLE TO RECORD IT. If the flag cannot
    // be written (private mode, storage disabled, quota exhausted) then nothing
    // on this device can tell us the reset already happened — and reloading
    // would repeat forever. Clearing the caches is still worth doing: it takes
    // effect on the next natural navigation, with no loop risk.
    var canRecord = writeFlag();

    // Free any worker stuck in `waiting`. Harmless when there is none, and the
    // only fix for a device parked on a broken build.
    promoteWaitingWorker();

    clearRuntimeCaches().then(function (cachesCleared) {
      if (!canRecord) return; // never loop: see above
      if (cachesCleared === 0 && localCleared === 0) {
        // Nothing stale on disk (a first-ever visit, or already clean). The flag
        // is written, so this check never repeats — and there is nothing to
        // reload FOR, so skip it.
        return;
      }
      try {
        window.location.reload();
      } catch {
        /* reload blocked: the cleared caches still help on the next visit */
      }
    });
  }

  // Run the reset check BEFORE anything else on the page.
  (function maybeReset() {
    if (readFlag() === RESET_VERSION) return; // normal path, every later visit
    if (alreadyGuardedThisSession()) return; // already reset once this session
    fullResetAndReload();
  })();

  // =========================================================================
  // JOB 2 — CAPTURE THE INSTALL PROMPT AS EARLY AS POSSIBLE
  // =========================================================================
  // `beforeinstallprompt` fires AT MOST ONCE per page load, and Chrome can fire
  // it before the app bundle has downloaded and run `initPwa()`. When that race
  // is lost the event is gone for the session, and the install button falls back
  // to instructions even though one-tap install was available. This listener is
  // installed in the first milliseconds; the app adopts the event at boot.
  var PROMPT_KEY = '__ezwDeferredInstallPrompt';

  window.addEventListener(
    'beforeinstallprompt',
    function (event) {
      // Suppress Chrome's own mini-infobar so our button is the only affordance.
      // This only hides the default UI — prompt() still works later.
      event.preventDefault();
      window[PROMPT_KEY] = event;
      try {
        window.dispatchEvent(new CustomEvent('ezw:installpromptready'));
      } catch {
        /* very old browsers: the property is still there for the boot path */
      }
    },
    { passive: false }
  );

  // `appinstalled` can also fire early on a fast reload straight after install.
  window.addEventListener('appinstalled', function () {
    window[PROMPT_KEY] = null;
    try {
      window.dispatchEvent(new CustomEvent('ezw:appinstalled'));
    } catch {
      /* non-fatal */
    }
  });
})();
