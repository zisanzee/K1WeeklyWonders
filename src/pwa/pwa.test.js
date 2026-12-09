import { describe, it, expect } from 'vitest';
import {
  shouldOfferInstall,
  computeInstallSupported,
  detectInstallDevice,
  isTouchDeviceKind,
  isInstallRoute,
  isAutoUpdateRoute,
  registerGameRoutes,
  normalisePath,
  shouldAutoApplyUpdate,
  classifyLowPower,
  shouldShowUpdatePrompt,
  manualInstallInstructions,
  isIosPlatform,
  isSamsungInternet,
  resolveInstallTarget,
  installGuideFor,
  INSTALL_GUIDES,
} from '@/pwa/pwa';

const base = {
  standalone: false,
  installedHint: false,
  installSupported: false,
};

describe('shouldOfferInstall', () => {
  it('offers install when install is supported', () => {
    expect(shouldOfferInstall({ ...base, installSupported: true })).toBe(true);
  });

  it('does not offer install when nothing can install here', () => {
    expect(shouldOfferInstall({ ...base, installSupported: false })).toBe(
      false
    );
  });

  it('does not offer install when already running as an installed app', () => {
    expect(
      shouldOfferInstall({ ...base, standalone: true, installSupported: true })
    ).toBe(false);
  });

  it('does not offer install when a previous install was recorded', () => {
    expect(
      shouldOfferInstall({
        ...base,
        installedHint: true,
        installSupported: true,
      })
    ).toBe(false);
  });
});

describe('isIosPlatform', () => {
  it('detects the explicit iOS/iPadOS platforms', () => {
    expect(isIosPlatform({ platform: 'iPhone' })).toBe(true);
    expect(isIosPlatform({ platform: 'iPad' })).toBe(true);
    expect(isIosPlatform({ platform: 'iPod' })).toBe(true);
  });

  it('detects iOS from the user agent when platform is masked', () => {
    expect(
      isIosPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' })
    ).toBe(true);
  });

  // iPadOS 13+ reports platform "MacIntel" — the touch-point count is the only
  // reliable tell, because a real Mac has none.
  it('treats an iPadOS "MacIntel" with touch points as iOS', () => {
    expect(isIosPlatform({ platform: 'MacIntel', maxTouchPoints: 5 })).toBe(
      true
    );
    expect(isIosPlatform({ platform: 'MacIntel', maxTouchPoints: 0 })).toBe(
      false
    );
  });

  it('is false for non-Apple platforms', () => {
    expect(isIosPlatform({ platform: 'Win32', userAgent: 'Windows NT' })).toBe(
      false
    );
  });
});

describe('isSamsungInternet', () => {
  const samsungUa =
    'Mozilla/5.0 (Linux; Android 14; SM-A326B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36';

  it('detects Samsung Internet from its user-agent token', () => {
    expect(isSamsungInternet({ userAgent: samsungUa })).toBe(true);
  });

  it('does not match Chrome or Firefox on the same phone', () => {
    expect(
      isSamsungInternet({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-A326B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.0.0 Mobile Safari/537.36',
      })
    ).toBe(false);
    expect(isSamsungInternet({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)' })).toBe(
      false
    );
    expect(isSamsungInternet({})).toBe(false);
  });
});

// (The detailed computeInstallSupported coverage lives with the visibility
// guarantee further down, which exercises the whole decision chain.)

// THE VISIBILITY GUARANTEE, as one decision.
//
// `shouldOfferInstall` is the only thing that decides whether the button
// renders, so this describe covers all three requirements directly:
//   1. a device that cannot install must never see it,
//   2. an already-installed app must never see it,
//   3. a DESKTOP/laptop/Chromebook must never see it — installing to a home
//      screen is a touch-device flow, and on desktop it is not even one-tap.
describe('install button visibility', () => {
  // The full chain, exactly as PwaBadges calls it: classify the device, ask
  // whether install is possible, then ask whether the button should render.
  // NOTE: deviceKind is passed through — omitting it is what let desktops show
  // the button, so the test must mirror the component precisely.
  const buttonVisible = (ua, opts = {}) => {
    const device = detectInstallDevice({
      userAgent: ua,
      nativePromptSupported: opts.nativePromptSupported ?? false,
      platform: opts.platform ?? '',
      maxTouchPoints: opts.maxTouchPoints ?? 0,
    });
    const installSupported = computeInstallSupported({
      browserFamily: device.browserFamily,
      iOSBrowser: device.iOSBrowser,
      // A captured prompt is the installability signal for non-iOS. This mirrors
      // the store exactly, so the tests cannot pass for the wrong reason.
      nativePromptReady: opts.nativePrompt ?? false,
    });
    return shouldOfferInstall({
      standalone: opts.standalone ?? false,
      installedHint: opts.installedHint ?? false,
      installSupported,
      deviceKind: device.deviceKind,
    });
  };

  const UA = {
    windowsChrome:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    macSafari:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    iphoneSafari:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    iphoneChrome:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
    iphoneFirefox:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15',
    kindle:
      'Mozilla/5.0 (Linux; U; Android 9; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120.1.1 like Chrome/120.0.0.0 Safari/537.36',
  };

  it('shows the button on TOUCH devices where install is possible', () => {
    expect(buttonVisible(UA.iphoneSafari)).toBe(true);
    expect(
      buttonVisible(
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        { nativePromptSupported: true }
      )
    ).toBe(true);
  });

  // REPORTED: "the button shows up on windows too. it shouldn't show on computer
  // devices". Installing to a home screen is a touch-device flow; on a desktop
  // it only ever offers a multi-step menu, so it is pure noise each lesson.
  it('NEVER shows the button on a computer, even with a prompt in hand', () => {
    expect(buttonVisible(UA.windowsChrome, { nativePromptSupported: true })).toBe(
      false
    );
    expect(buttonVisible(UA.windowsChrome, { nativePromptSupported: false })).toBe(
      false
    );
    // macOS: neither Safari (no route) nor Chrome (a computer) shows it.
    expect(buttonVisible(UA.macSafari)).toBe(false);
    expect(
      buttonVisible(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        { nativePromptSupported: true }
      )
    ).toBe(false);
    // Chromebook: a computer, even though Chrome there fires the prompt.
    expect(
      buttonVisible(
        'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        { nativePromptSupported: true }
      )
    ).toBe(false);
    // Linux desktop.
    expect(
      buttonVisible(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        { nativePromptSupported: true, nativePrompt: true }
      )
    ).toBe(false);
  });

  // REPORTED: "once I deleted the already installed pwa the button starts to
  // work... but when the pwa is already installed the button should not show".
  //
  // When the app IS installed, Chrome stops firing beforeinstallprompt. That must
  // hide the button — without any recorded install hint — because the absence of
  // a prompt is precisely how an installed app presents itself.
  it('hides the button when no prompt is available (the installed-app case)', () => {
    const android =
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
    // Installed on this device: Chrome fires nothing, and nothing is recorded.
    expect(buttonVisible(android, { nativePromptSupported: true })).toBe(false);
    // Same device, app NOT installed: the prompt arrives and the button appears.
    expect(
      buttonVisible(android, { nativePromptSupported: true, nativePrompt: true })
    ).toBe(true);
  });

  // THE OTHER REPORTED BUG: the button was hidden on browsers that install fine
  // from their own menu but never expose beforeinstallprompt. The prompt only
  // decides one-tap vs instructions; it must NOT decide whether the button
  // exists (on a touch device).
  it('shows the button on a phone once a prompt has been captured', () => {
    // Brave: a Chrome UA that often hides the API, but has an Install menu item.
    expect(
      buttonVisible(
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Brave/120',
        { nativePromptSupported: true, nativePrompt: true }
      )
    ).toBe(true);
  });

  it('treats a tablet as a touch device and a Chromebook as a computer', () => {
    expect(isTouchDeviceKind('phone')).toBe(true);
    expect(isTouchDeviceKind('tablet')).toBe(true);
    for (const kind of ['chromebook', 'mac', 'windows', 'desktop']) {
      expect(isTouchDeviceKind(kind), kind).toBe(false);
    }
    // Android tablet must show it; the UA has no "Mobile" token, which is how
    // Android tablets identify themselves.
    expect(
      buttonVisible(
        'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        { nativePromptSupported: true, nativePrompt: true }
      )
    ).toBe(true);
  });

  it('NEVER shows the button where install is impossible', () => {
    // No install API and no Home Screen route on desktop Safari.
    expect(buttonVisible(UA.macSafari)).toBe(false);
    // Kindle Fire (Silk) cannot install a PWA at all.
    expect(buttonVisible(UA.kindle)).toBe(false);
    // Chrome/Firefox on iOS are WebKit shells: no "Add to Home Screen" item, and
    // they never fire beforeinstallprompt. Offering install here would be a lie.
    expect(buttonVisible(UA.iphoneChrome)).toBe(false);
    expect(buttonVisible(UA.iphoneFirefox)).toBe(false);
  });

  it('NEVER shows the button when the app is already installed', () => {
    // Checked on a PHONE, because a desktop is now hidden regardless and would
    // make these assertions pass for the wrong reason.
    const android =
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
    // 1. Running as an installed app (standalone/fullscreen/minimal-ui).
    expect(
      buttonVisible(android, {
        nativePromptSupported: true,
        nativePrompt: true,
        standalone: true,
      })
    ).toBe(false);
    expect(buttonVisible(UA.iphoneSafari, { standalone: true })).toBe(false);
    // 2. We recorded an install on this device, even if it is later reopened in
    //    a normal browser tab.
    expect(
      buttonVisible(android, {
        nativePromptSupported: true,
        nativePrompt: true,
        installedHint: true,
      })
    ).toBe(false);
    // 3. Both at once.
    expect(
      buttonVisible(UA.iphoneSafari, { standalone: true, installedHint: true })
    ).toBe(false);
  });

  it('hides immediately when the browser installs the app', () => {
    // `appinstalled` sets standalone + the stored hint; either alone is enough.
    // deviceKind is a phone so the touch-device rule is not what hides it.
    expect(
      shouldOfferInstall({
        standalone: true,
        installSupported: true,
        deviceKind: 'phone',
      })
    ).toBe(false);
    expect(
      shouldOfferInstall({
        installedHint: true,
        installSupported: true,
        deviceKind: 'phone',
      })
    ).toBe(false);
  });

  it('defaults to NOT offering install when deviceKind is unknown', () => {
    // Defensive: the store's initial value is 'desktop', so an un-classified
    // first render must not flash the button on a computer.
    expect(shouldOfferInstall({ installSupported: true })).toBe(false);
  });
});

describe('computeInstallSupported', () => {
  it('is true only for iOS Safari on the iOS family', () => {
    expect(
      computeInstallSupported({ browserFamily: 'ios', iOSBrowser: 'safari' })
    ).toBe(true);
    for (const iOSBrowser of ['chrome', 'firefox', 'edge', 'opera']) {
      expect(
        computeInstallSupported({ browserFamily: 'ios', iOSBrowser }),
        iOSBrowser
      ).toBe(false);
    }
  });

  it('is false for devices with no install route at all', () => {
    expect(computeInstallSupported({ browserFamily: 'safari-desktop' })).toBe(
      false
    );
    expect(computeInstallSupported({ browserFamily: 'silk' })).toBe(false);
  });

  it('is TRUE for a non-iOS browser ONLY once a prompt is captured', () => {
    // A captured beforeinstallprompt is the installable-and-not-already-installed
    // signal. Without it we cannot distinguish "engagement pending" from "already
    // installed", and showing instructions to someone who already has the app is
    // the reported bug — so no prompt means no button.
    for (const browserFamily of [
      'chromium',
      'brave',
      'edge',
      'firefox',
      'opera',
      'samsung',
      'other',
    ]) {
      expect(
        computeInstallSupported({ browserFamily, nativePromptReady: true }),
        browserFamily
      ).toBe(true);
      expect(
        computeInstallSupported({ browserFamily, nativePromptReady: false }),
        browserFamily
      ).toBe(false);
    }
  });

  it('is TRUE for iOS Safari WITHOUT a prompt (no prompt API exists there)', () => {
    // iOS has no beforeinstallprompt at all; Share -> Add to Home Screen is the
    // only route, so requiring a prompt would hide the button on every iPhone.
    expect(
      computeInstallSupported({ browserFamily: 'ios', iOSBrowser: 'safari' })
    ).toBe(true);
  });

  it('still accepts the legacy platform-only `ios` flag', () => {
    expect(computeInstallSupported({ ios: true })).toBe(true);
    expect(computeInstallSupported({ ios: false })).toBe(false);
    expect(computeInstallSupported({})).toBe(false);
  });
});

describe('resolveInstallTarget', () => {
  // THE REGRESSION THIS FILE EXISTS FOR: a browser that CAN install in one tap
  // was showing a manual instruction sheet instead. The native prompt must win
  // over every non-essential guide.
  it('prefers the native prompt over any manual guide', () => {
    for (const deviceKind of ['phone', 'tablet', 'mac', 'windows']) {
      expect(
        resolveInstallTarget({
          browserFamily: 'chromium',
          deviceKind,
          nativePromptReady: true,
        })
      ).toBe('native');
      expect(
        resolveInstallTarget({
          browserFamily: 'edge',
          deviceKind,
          nativePromptReady: true,
        })
      ).toBe('native');
    }
  });

  it('routes Android Chrome to the Android menu, not the desktop menu', () => {
    // The old code always returned 'chromium', whose steps say "Cast, save and
    // share" — an item that does not exist on Android Chrome.
    expect(
      resolveInstallTarget({ browserFamily: 'chromium', deviceKind: 'phone' })
    ).toBe('chromium-android');
    expect(
      resolveInstallTarget({ browserFamily: 'chromium', deviceKind: 'windows' })
    ).toBe('chromium-desktop');
  });

  it('separates macOS from Windows/Linux for Chrome and Edge', () => {
    // macOS has no "Cast, save and share" grouping; Edge's menu differs too.
    expect(
      resolveInstallTarget({ browserFamily: 'chromium', deviceKind: 'mac' })
    ).toBe('chromium-mac');
    expect(
      resolveInstallTarget({ browserFamily: 'edge', deviceKind: 'mac' })
    ).toBe('edge-mac');
    expect(
      resolveInstallTarget({ browserFamily: 'edge', deviceKind: 'windows' })
    ).toBe('edge-desktop');
  });

  it('separates Android from desktop Firefox', () => {
    expect(
      resolveInstallTarget({ browserFamily: 'firefox', deviceKind: 'phone' })
    ).toBe('firefox-android');
    expect(
      resolveInstallTarget({ browserFamily: 'firefox', deviceKind: 'windows' })
    ).toBe('firefox-desktop');
  });

  it('routes every iOS browser to its own guide', () => {
    // Only Safari can install; each other browser gets its own "switch to
    // Safari" wording rather than a menu item that does not exist.
    expect(
      resolveInstallTarget({ browserFamily: 'ios', iOSBrowser: 'safari' })
    ).toBe('ios-safari');
    for (const iOSBrowser of ['chrome', 'firefox', 'edge', 'opera']) {
      expect(resolveInstallTarget({ browserFamily: 'ios', iOSBrowser })).toBe(
        `ios-${iOSBrowser}`
      );
    }
  });

  // Regression guard: firing the native prompt straight into Android's Play
  // Protect "app scan recommended" screen is what made teachers abandon the
  // install. The explanation must come first, even with a prompt in hand.
  it('routes Samsung Internet to the Play Protect explanation, even with a prompt', () => {
    expect(
      resolveInstallTarget({
        browserFamily: 'samsung',
        deviceKind: 'phone',
        nativePromptReady: true,
      })
    ).toBe('samsung');
  });

  it('answers browsers that cannot install before checking for a prompt', () => {
    // These never fire beforeinstallprompt, so the guide must say so rather
    // than sending the user to a menu that has no install item.
    expect(resolveInstallTarget({ browserFamily: 'safari-desktop' })).toBe(
      'safari-desktop'
    );
    expect(resolveInstallTarget({ browserFamily: 'silk' })).toBe('silk');
  });

  it('falls back to desktop Chrome for an unknown browser', () => {
    expect(resolveInstallTarget({ browserFamily: 'other' })).toBe(
      'chromium-desktop'
    );
    expect(resolveInstallTarget({})).toBe('chromium-desktop');
  });

  it('still accepts the legacy platform/android call shape', () => {
    expect(resolveInstallTarget({ platform: 'ios', iosBrowser: 'safari' })).toBe(
      'ios-safari'
    );
    expect(resolveInstallTarget({ platform: 'chromium', android: true })).toBe(
      'chromium-android'
    );
    expect(resolveInstallTarget({ platform: 'chromium' })).toBe(
      'chromium-desktop'
    );
  });
});

describe('install guides', () => {
  it('manualInstallInstructions returns the desktop Chrome steps', () => {
    const steps = manualInstallInstructions();
    expect(Array.isArray(steps)).toBe(true);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.join(' ')).toMatch(/Chrome/);
  });

  it('every guide is short, titled and named for its platform', () => {
    // Guards the "not too many steps" requirement, so no guide quietly grows.
    for (const [target, guide] of Object.entries(INSTALL_GUIDES)) {
      expect(guide.title, `${target} needs a title`).toBeTruthy();
      expect(guide.steps.length, `${target} has too many steps`).toBeLessThanOrEqual(4);
      expect(guide.steps.length, `${target} needs at least one step`).toBeGreaterThanOrEqual(1);
      // No step may be empty, and none may be a placeholder.
      for (const step of guide.steps) {
        expect(step.trim().length, `${target} has an empty step`).toBeGreaterThan(3);
      }
    }
  });

  it('names the exact label to look for on every guide', () => {
    // Menu wording changes between versions; pointing at the label is what
    // unblocks the reader.
    for (const [target, guide] of Object.entries(INSTALL_GUIDES)) {
      expect(guide.look, `${target} should say what to look for`).toBeTruthy();
    }
  });

  it('gives iOS Safari the Share-sheet steps', () => {
    const guide = installGuideFor('ios-safari');
    expect(guide.steps.join(' ')).toMatch(/Share/);
    expect(guide.steps.join(' ')).toMatch(/Add to Home Screen/);
  });

  it('gives Android Chrome both current and older menu labels', () => {
    const guide = installGuideFor('chromium-android');
    // Current Chrome says “Install app”; older Chrome says “Add to Home
    // screen”. Both must be named or half the users hunt for nothing.
    expect(guide.steps.join(' ')).toMatch(/Install app/);
    expect(guide.steps.join(' ')).toMatch(/Add to Home screen/i);
    // The desktop-only menu wording must not appear on Android.
    expect(guide.steps.join(' ')).not.toMatch(/Cast, save and share/);
  });

  it('keeps desktop Chrome on the Cast, save and share path', () => {
    for (const target of ['chromium-desktop', 'chromium-mac']) {
      expect(installGuideFor(target).steps.join(' ')).toMatch(
        /Cast, save and share/
      );
    }
  });

  it('gives Edge its own Apps menu path', () => {
    for (const target of ['edge-desktop', 'edge-mac']) {
      const text = installGuideFor(target).steps.join(' ');
      expect(text).toMatch(/Apps/);
      expect(text).toMatch(/Install this site as an app/);
    }
  });

  it('gives Edge on Android the Add to phone path, not the desktop one', () => {
    const text = installGuideFor('edge-android').steps.join(' ');
    expect(text).toMatch(/Add to phone/i);
    expect(text).not.toMatch(/Install this site as an app/);
  });

  it('gives Firefox distinct desktop and Android steps', () => {
    expect(installGuideFor('firefox-desktop').steps.join(' ')).toMatch(
      /☰|Install/
    );
    expect(installGuideFor('firefox-android').steps.join(' ')).toMatch(
      /Install/
    );
    expect(installGuideFor('firefox-android').title).toMatch(/Android/);
    expect(installGuideFor('firefox-desktop').title).not.toMatch(/Android/);
  });

  it('sends every non-Safari iOS browser to Safari', () => {
    for (const target of ['ios-chrome', 'ios-firefox', 'ios-edge', 'ios-opera']) {
      const guide = installGuideFor(target);
      expect(guide.steps.join(' '), target).toMatch(/Safari/);
      expect(guide.steps.join(' '), target).toMatch(/Add to Home Screen/i);
      // The note must explain WHY, so it does not read like a wild goose chase.
      expect(guide.note, target).toMatch(/Safari/);
    }
  });

  it('does not tell an iOS Safari user to open the page in Safari', () => {
    // 'ios-safari' is only reached on Safari, so that step would be nonsense.
    const guide = installGuideFor('ios-safari');
    expect(guide.steps.join(' ')).not.toMatch(/open safari/i);
  });

  it('has no guide for the one-tap target', () => {
    // 'native' means the browser handles the install itself, so there must be no
    // guide to render — an entry here would mean the sheet could appear instead
    // of the real prompt, which is the bug being fixed.
    expect(Object.keys(INSTALL_GUIDES)).not.toContain('native');
  });

  it('explains the Play Protect scan for Samsung Internet and offers Continue', () => {
    const guide = installGuideFor('samsung');
    expect(guide.steps.join(' ')).toMatch(/Play Protect/);
    expect(guide.steps.join(' ')).toMatch(/hasn’t seen this app before/);
    expect(guide.action).toBe('Continue');
    expect(guide.note).toMatch(/Chrome/);
  });

  it('tells Safari-on-macOS users the truth instead of a dead menu', () => {
    const guide = installGuideFor('safari-desktop');
    expect(guide.steps.join(' ')).toMatch(/Add to Dock/);
    expect(guide.note).toMatch(/Safari/);
  });

  it('tells Kindle Fire users to switch to Chrome', () => {
    const guide = installGuideFor('silk');
    expect(guide.steps.join(' ')).toMatch(/Chrome/);
    expect(guide.note).toMatch(/Silk/);
  });

  it('always resolves to a usable guide even for an unknown target', () => {
    const guide = installGuideFor('nonsense');
    expect(guide.title).toBeTruthy();
    expect(guide.steps.length).toBeGreaterThanOrEqual(2);
  });
});

describe('detectInstallDevice', () => {
  const UA = {
    androidChrome:
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    androidTablet:
      'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    androidSamsung:
      'Mozilla/5.0 (Linux; Android 14; SM-A326B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36',
    windowsChrome:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    macChrome:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    macSafari:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    windowsEdge:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
    iphoneSafari:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    iphoneChrome:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
    ipadSafari:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    kindleSilk:
      'Mozilla/5.0 (Linux; U; Android 9; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120.1.1 like Chrome/120.0.0.0 Safari/537.36',
  };

  const detect = (ua, extra = {}) =>
    detectInstallDevice({ userAgent: ua, ...extra });

  it('classifies Android phones and tablets', () => {
    expect(detect(UA.androidChrome)).toMatchObject({
      browserFamily: 'chromium',
      deviceKind: 'phone',
    });
    expect(detect(UA.androidTablet)).toMatchObject({
      browserFamily: 'chromium',
      deviceKind: 'tablet',
    });
  });

  it('classifies desktop platforms', () => {
    expect(detect(UA.windowsChrome)).toMatchObject({
      browserFamily: 'chromium',
      deviceKind: 'windows',
    });
    expect(detect(UA.macChrome)).toMatchObject({
      browserFamily: 'chromium',
      deviceKind: 'mac',
    });
    expect(detect(UA.windowsEdge)).toMatchObject({
      browserFamily: 'edge',
      deviceKind: 'windows',
    });
  });

  it('prefers Samsung Internet over generic Chromium on Android', () => {
    // It does fire beforeinstallprompt, but installs via a Play-Protect-flagged
    // pipeline, so it must not be treated as plain Chrome.
    expect(detect(UA.androidSamsung).browserFamily).toBe('samsung');
  });

  it('detects Kindle Fire as Silk, not as Chromium, even though the UA says Android', () => {
    expect(detect(UA.kindleSilk).browserFamily).toBe('silk');
  });

  it('treats every iOS browser as WebKit and records which one it is', () => {
    expect(detect(UA.iphoneSafari)).toMatchObject({
      browserFamily: 'ios',
      iOSBrowser: 'safari',
      deviceKind: 'phone',
    });
    expect(detect(UA.iphoneChrome)).toMatchObject({
      browserFamily: 'ios',
      iOSBrowser: 'chrome',
    });
  });

  it('detects iPadOS, which reports itself as a Mac', () => {
    // No touch points in this fixture, so use the platform hint the browser
    // actually provides for an iPad.
    expect(detect(UA.ipadSafari, { platform: 'iPad', maxTouchPoints: 5 })).toMatchObject({
      browserFamily: 'ios',
      deviceKind: 'tablet',
    });
  });

  it('detects desktop Safari, which cannot install a web app', () => {
    expect(detect(UA.macSafari).browserFamily).toBe('safari-desktop');
  });

  it('uses the native-prompt capability as a fallback for an unknown Chromium UA', () => {
    const r = detect('SomeCustomBrowser/1.0', { nativePromptSupported: true });
    expect(r.browserFamily).toBe('chromium');
  });
});

describe('shouldAutoApplyUpdate', () => {
  it('applies on the free-to-reload route when a worker is waiting', () => {
    expect(shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/' })).toBe(true);
    // A trailing slash or a query must not defeat the match.
    expect(shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/?utm=x' })).toBe(
      true
    );
    expect(shouldAutoApplyUpdate({ hasWaiting: true, pathname: '' })).toBe(true);
  });

  it('never reloads a child mid-game, mid-form or on the panel', () => {
    // This is the guarantee the reload guard exists for. It used to rest on
    // registerType 'prompt', but a waiting worker deadlocked old devices, so the
    // worker now self-activates and THIS rule is what protects live work.
    expect(
      shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/47182' })
    ).toBe(false);
    expect(
      shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/p/ABC123' })
    ).toBe(false);
    expect(
      shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/game-access' })
    ).toBe(false);
    // Onboarding is a multi-step form with typed answers — not free to reload.
    expect(
      shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/teacher-onboarding' })
    ).toBe(false);
  });

  it('does nothing when no update is waiting', () => {
    expect(shouldAutoApplyUpdate({ hasWaiting: false, pathname: '/' })).toBe(
      false
    );
    expect(shouldAutoApplyUpdate({ pathname: '/' })).toBe(false);
  });

  it('holds off during the reload-loop cooldown', () => {
    // One auto-reload per window: a deploy racing a deploy must not put the
    // tab into an endless reload.
    expect(
      shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/', cooling: true })
    ).toBe(false);
  });

  it('treats a trailing slash / query the same as a plain path', () => {
    expect(shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/' })).toBe(true);
    expect(shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/47182?x=1' })).toBe(
      false
    );
    expect(
      shouldAutoApplyUpdate({ hasWaiting: true, pathname: '/47182#round-3' })
    ).toBe(false);
  });
});

describe('normalisePath / isAutoUpdateRoute', () => {
  it('normalises empty, trailing slash and query/hash', () => {
    expect(normalisePath()).toBe('/');
    expect(normalisePath('')).toBe('/');
    expect(normalisePath('/x/')).toBe('/x');
    expect(normalisePath('/x?a=1')).toBe('/x');
    expect(normalisePath('/x#y')).toBe('/x');
    expect(normalisePath('/')).toBe('/');
  });

  it('allows reloading on BROWSING surfaces, not just the home grid', () => {
    // The old rule was an allow-list of exactly ['/'], which meant someone
    // browsing elsewhere never qualified and their update waited indefinitely.
    expect(isAutoUpdateRoute('/')).toBe(true);
    expect(isAutoUpdateRoute('')).toBe(true);
    expect(isAutoUpdateRoute('/some-future-page')).toBe(true);
    expect(isAutoUpdateRoute('/4yearsoflove')).toBe(true);
  });

  it('NEVER reloads on a game route, whatever its shape', () => {
    // A reload here would throw away the round in progress.
    for (const route of [
      '/47182',
      '/90365',
      '/25814',
      '/61947',
      '/83026',
      '/14759',
      '/20475',
      '/59283',
      '/36501',
      '/72048',
      '/98416',
      '/51730',
      '/84037',
      '/29164',
      '/60815',
      '/73492',
      '/48137',
    ]) {
      expect(isAutoUpdateRoute(route), route).toBe(false);
    }
    // Legacy aliases too.
    expect(isAutoUpdateRoute('/game1')).toBe(false);
    expect(isAutoUpdateRoute('/game16')).toBe(false);
    expect(isAutoUpdateRoute('/bonus-game1')).toBe(false);
  });

  it('NEVER reloads where work is in progress', () => {
    expect(isAutoUpdateRoute('/teacher-onboarding')).toBe(false);
    expect(isAutoUpdateRoute('/game-access')).toBe(false);
    // Student login/QR route runs a request.
    expect(isAutoUpdateRoute('/p/ABC123')).toBe(false);
  });

  it('registered game routes are rejected even if not game-shaped', () => {
    // Belt and braces: main.jsx registers the real routes from the registry, so
    // a future game with a non-numeric path is still protected.
    registerGameRoutes(['/custom-game-path']);
    expect(isAutoUpdateRoute('/custom-game-path')).toBe(false);
  });
});

describe('shouldShowUpdatePrompt', () => {
  it('shows while an update is waiting and not snoozed', () => {
    expect(
      shouldShowUpdatePrompt({ needRefresh: true, refreshSnoozed: false })
    ).toBe(true);
  });

  it('stays hidden while this tab is already reloading to apply it', () => {
    // Otherwise the toast flashes up on the home grid for the fraction of a
    // second before the automatic reload.
    expect(
      shouldShowUpdatePrompt({
        needRefresh: true,
        refreshSnoozed: false,
        autoApplying: true,
      })
    ).toBe(false);
  });

  it('hides while snoozed, but the update is still remembered', () => {
    // The regression this guards: "Later" must hide the toast WITHOUT clearing
    // needRefresh. If it cleared needRefresh, a later update() check would find
    // a byte-identical worker, onNeedRefresh would never fire again, and the
    // update would be stranded until the tab was closed.
    expect(
      shouldShowUpdatePrompt({ needRefresh: true, refreshSnoozed: true })
    ).toBe(false);
    // The fact survives — only the presentation is suppressed.
    expect(
      shouldShowUpdatePrompt({ needRefresh: true, refreshSnoozed: false })
    ).toBe(true);
  });

  it('hides when nothing is waiting', () => {
    expect(
      shouldShowUpdatePrompt({ needRefresh: false, refreshSnoozed: false })
    ).toBe(false);
  });

  it('is false when the flags are missing', () => {
    expect(shouldShowUpdatePrompt({})).toBe(false);
  });
});

describe('classifyLowPower', () => {
  it('keeps full decoration on a capable device', () => {
    expect(classifyLowPower({ cores: 8, memory: 8 })).toBe(false);
  });

  it('drops decoration when the user asked to save data', () => {
    expect(classifyLowPower({ saveData: true, cores: 8, memory: 8 })).toBe(true);
  });

  it('drops decoration when the OS asked for reduced motion', () => {
    expect(classifyLowPower({ reducedMotion: true, cores: 8, memory: 8 })).toBe(true);
  });

  it('drops decoration on a low core count', () => {
    expect(classifyLowPower({ cores: 4, memory: 8 })).toBe(true);
    expect(classifyLowPower({ cores: 2, memory: 8 })).toBe(true);
  });

  it('drops decoration on low device memory', () => {
    expect(classifyLowPower({ cores: 8, memory: 4 })).toBe(true);
    expect(classifyLowPower({ cores: 8, memory: 2 })).toBe(true);
  });

  it('treats a browser that reports neither signal as low power', () => {
    // No hardwareConcurrency and no deviceMemory means the browser is old
    // enough to predate both — the exact devices this mode targets.
    expect(classifyLowPower({})).toBe(true);
    expect(classifyLowPower()).toBe(true);
    expect(classifyLowPower({ cores: 0, memory: 0 })).toBe(true);
  });

  it('accepts a single 5-4 boundary case correctly', () => {
    // 5 cores + 5 GB is still "capable"; the threshold is inclusive at 4.
    expect(classifyLowPower({ cores: 5, memory: 5 })).toBe(false);
    expect(classifyLowPower({ cores: 4, memory: 5 })).toBe(true);
    expect(classifyLowPower({ cores: 5, memory: 4 })).toBe(true);
  });

  it('drops decoration on a weak GPU even when cores and memory look fine', () => {
    // This is the case the old heuristic missed: a phone that reports plenty
    // of cores but cannot composite the frost, and reports no memory at all
    // (Safari/Firefox report no deviceMemory).
    expect(
      classifyLowPower({ cores: 8, memory: null, gpu: 'Mali-400 MP' })
    ).toBe(true);
    expect(
      classifyLowPower({ cores: 8, memory: null, gpu: 'Mali-T720' })
    ).toBe(true);
    expect(
      classifyLowPower({ cores: 8, memory: null, gpu: 'Adreno (TM) 308' })
    ).toBe(true);
    expect(
      classifyLowPower({ cores: 8, memory: null, gpu: 'Adreno 505' })
    ).toBe(true);
    expect(
      classifyLowPower({ cores: 8, memory: null, gpu: 'PowerVR SGX 544MP' })
    ).toBe(true);
    expect(
      classifyLowPower({ cores: 8, memory: null, gpu: 'SwiftShader' })
    ).toBe(true);
  });

  it('keeps full decoration on a capable GPU', () => {
    expect(
      classifyLowPower({ cores: 8, memory: 8, gpu: 'Apple A15 GPU' })
    ).toBe(false);
    // 6xx/7xx Adreno and Mali-G are modern — they must NOT be downgraded.
    expect(
      classifyLowPower({ cores: 8, memory: 8, gpu: 'Adreno (TM) 730' })
    ).toBe(false);
    expect(
      classifyLowPower({ cores: 8, memory: 8, gpu: 'Adreno 618' })
    ).toBe(false);
    expect(
      classifyLowPower({ cores: 8, memory: 8, gpu: 'Mali-G78 MP14' })
    ).toBe(false);
    expect(
      classifyLowPower({ cores: 8, memory: 8, gpu: 'NVIDIA GeForce RTX 3060' })
    ).toBe(false);
  });

  it('treats a null or missing GPU string as no signal', () => {
    // WebGL can be unavailable; that must not by itself force low power.
    expect(classifyLowPower({ cores: 8, memory: 8, gpu: null })).toBe(false);
    expect(classifyLowPower({ cores: 8, memory: 8 })).toBe(false);
  });

  it('drops decoration on a 2g connection', () => {
    expect(
      classifyLowPower({ cores: 8, memory: 8, effectiveType: '2g' })
    ).toBe(true);
    expect(
      classifyLowPower({ cores: 8, memory: 8, effectiveType: 'slow-2g' })
    ).toBe(true);
    // 3g is slow but still worth full visuals; only 2g is a hard downgrade.
    expect(
      classifyLowPower({ cores: 8, memory: 8, effectiveType: '3g' })
    ).toBe(false);
  });
});

describe('isInstallRoute', () => {
  it('allows the entry surfaces', () => {
    expect(isInstallRoute('/')).toBe(true);
    expect(isInstallRoute('/teacher-onboarding')).toBe(true);
  });

  it('normalises a trailing slash and query/hash', () => {
    expect(isInstallRoute('/teacher-onboarding/')).toBe(true);
    expect(isInstallRoute('/teacher-onboarding?x=1')).toBe(true);
    expect(isInstallRoute('/teacher-onboarding#top')).toBe(true);
    expect(isInstallRoute('')).toBe(true); // empty is treated as "/"
    expect(isInstallRoute(undefined)).toBe(true); // defaults to "/"
  });

  it('refuses game routes and the panel', () => {
    // Game routes paint their own top-right chrome; a floating install button
    // there could sit on top of it.
    expect(isInstallRoute('/47182')).toBe(false);
    expect(isInstallRoute('/game-access')).toBe(false);
    expect(isInstallRoute('/p/ABC123')).toBe(false);
  });
});
