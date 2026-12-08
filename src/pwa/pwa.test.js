import { describe, it, expect } from 'vitest';
import {
  shouldOfferInstall,
  isInstallRoute,
  isAutoUpdateRoute,
  normalisePath,
  shouldAutoApplyUpdate,
  classifyLowPower,
  shouldShowUpdatePrompt,
  manualInstallInstructions,
  isIosPlatform,
  isSamsungInternet,
  computeInstallSupported,
  resolveInstallTarget,
  installGuideFor,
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

describe('computeInstallSupported', () => {
  it('is true for iOS even without a native prompt', () => {
    expect(
      computeInstallSupported({ ios: true, nativePromptSupported: false })
    ).toBe(true);
  });

  it('is true for a Chromium prompt', () => {
    expect(
      computeInstallSupported({ ios: false, nativePromptSupported: true })
    ).toBe(true);
  });

  it('is false when neither route exists', () => {
    expect(computeInstallSupported({})).toBe(false);
  });
});

describe('resolveInstallTarget', () => {
  it('prefers the native prompt whenever it is ready', () => {
    expect(
      resolveInstallTarget({ nativePromptReady: true, platform: 'ios' })
    ).toBe('native');
  });

  it('routes iOS to the Share-sheet guide', () => {
    expect(resolveInstallTarget({ platform: 'ios' })).toBe('ios');
  });

  // Regression guard: firing the native prompt straight into Android's Play
  // Protect "app scan recommended" screen is what made teachers abandon the
  // install. The explanation must come first, even with a prompt in hand.
  it('routes Samsung Internet to the Play Protect explanation, even when a prompt is ready', () => {
    expect(
      resolveInstallTarget({ platform: 'samsung', nativePromptReady: true })
    ).toBe('samsung');
    expect(resolveInstallTarget({ platform: 'samsung' })).toBe('samsung');
  });

  it('routes Firefox to its own menu guide', () => {
    expect(resolveInstallTarget({ platform: 'firefox' })).toBe('firefox');
  });

  it('falls back to the Chromium menu guide', () => {
    expect(resolveInstallTarget({ platform: 'chromium' })).toBe('chromium');
    expect(resolveInstallTarget({})).toBe('chromium');
  });
});

describe('install guides', () => {
  it('manualInstallInstructions returns the Chromium steps', () => {
    const steps = manualInstallInstructions();
    expect(Array.isArray(steps)).toBe(true);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.join(' ')).toMatch(/Edge/);
    expect(steps.join(' ')).toMatch(/Chrome/);
  });

  it('gives iOS-specific steps mentioning the Share sheet', () => {
    const guide = installGuideFor('ios');
    expect(guide.steps.join(' ')).toMatch(/Share/);
    expect(guide.steps.join(' ')).toMatch(/Add to Home Screen/);
  });

  it('gives Firefox its own menu steps', () => {
    const guide = installGuideFor('firefox');
    expect(guide.steps.join(' ')).toMatch(/Firefox/);
  });

  it('explains the Play Protect scan for Samsung Internet and offers Continue', () => {
    const guide = installGuideFor('samsung');
    expect(guide.steps.join(' ')).toMatch(/Play Protect/);
    expect(guide.steps.join(' ')).toMatch(/hasn’t seen this app before/);
    expect(guide.action).toBe('Continue');
    // Pointing at Chrome is the only way to skip the check entirely.
    expect(guide.note).toMatch(/Chrome/);
  });

  it('always resolves to a usable guide even for an unknown target', () => {
    const guide = installGuideFor('nonsense');
    expect(guide.title).toBeTruthy();
    expect(guide.steps.length).toBeGreaterThanOrEqual(2);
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

  it('only the home grid is free to reload', () => {
    expect(isAutoUpdateRoute('/')).toBe(true);
    expect(isAutoUpdateRoute('')).toBe(true);
    expect(isAutoUpdateRoute('/teacher-onboarding')).toBe(false);
    expect(isAutoUpdateRoute('/47182')).toBe(false);
    expect(isAutoUpdateRoute('/game-access')).toBe(false);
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
