// Platform helpers: touch detection, safe-area variables and the native (Capacitor)
// shell hooks used by the Android build. Everything degrades to a no-op in a browser.

export const IS_TOUCH = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)')?.matches ?? false);
export const IS_APP = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

// Capacitor keeps insets in --safe-area-inset-* custom properties. Browsers with
// viewport-fit=cover provide env(safe-area-inset-*) instead, so measure env() with
// hidden probes and publish the values as the same custom properties the CSS uses.
function bootstrapSafeAreas() {
  const root = document.documentElement;
  if (!root || root.dataset.safeAreaReady) return;
  root.dataset.safeAreaReady = '1';
  const sides = ['top', 'right', 'bottom', 'left'];
  for (const side of sides) {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:env(safe-area-inset-${side},0px);width:0`;
    probe.dataset.safeArea = side;
    root.appendChild(probe);
  }
  const sync = () => {
    for (const side of sides) {
      const probe = root.querySelector(`[data-safe-area="${side}"]`);
      if (!probe) continue;
      const px = probe.getBoundingClientRect().height;
      if (px > 0) root.style.setProperty(`--safe-area-inset-${side}`, `${px}px`);
    }
  };
  requestAnimationFrame(sync);
  window.addEventListener('resize', sync);
  window.visualViewport?.addEventListener('resize', sync);
  window.addEventListener('orientationchange', () => requestAnimationFrame(sync));
}
bootstrapSafeAreas();

// The Capacitor App plugin is only needed inside the native shell; load it lazily so
// the browser bundle never pays for it.
// The Capacitor plugin object is a Proxy that answers every property lookup, so it must
// never be returned straight from an async function: awaiting the async result would ask
// the proxy for `then` and register a bogus native call.
async function loadAppPlugin() {
  if (!IS_APP) return { App: null };
  try {
    const module = await import('@capacitor/app');
    return { App: module.App };
  } catch {
    return { App: null };
  }
}

// Static markup carries a `data-touch-text` alternative for keyboard-only copy.
// On touch devices the swap happens once at startup; the keyboard text stays in the DOM.
export function applyTouchCopy(root = document) {
  if (!IS_TOUCH) return 0;
  let swapped = 0;
  for (const element of root.querySelectorAll('[data-touch-text], [data-touch-aria]')) {
    const text = element.getAttribute('data-touch-text');
    if (text && element.textContent !== text) { element.textContent = text; swapped += 1; }
    const aria = element.getAttribute('data-touch-aria');
    if (aria && element.getAttribute('aria-label') !== aria) { element.setAttribute('aria-label', aria); swapped += 1; }
  }
  return swapped;
}

// Wire the Android back button and pause/resume callbacks. `handlers.back` runs on every
// hardware back press; `handlers.pause` / `handlers.resume` fire when the app is
// backgrounded or foregrounded.
export async function installNativeShell(handlers = {}) {
  const { App } = await loadAppPlugin();
  if (!App) return { native: false };
  try {
    await App.addListener('backButton', () => handlers.back?.());
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) handlers.resume?.();
      else handlers.pause?.();
    });
  } catch {
    // Listener registration can fail on older shells; the app keeps working without it.
  }
  return {
    native: true,
    exit: () => App.exitApp(),
    getInfo: () => App.getInfo(),
  };
}
