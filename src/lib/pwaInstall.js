const DISMISS_STORAGE_KEY = 'cek_stok_pwa_install_dismissed_v1';

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  const byMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const byNavigator = Boolean(window.navigator && window.navigator.standalone);
  return byMedia || byNavigator;
}

function readDismissed() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
  } catch {
    // Abaikan bila storage diblokir (mis. mode privat)
  }
}

let state = {
  deferredPrompt: null,
  isStandalone: detectStandalone(),
  isInstalled: false,
  dismissed: readDismissed(),
  prompting: false,
};

const listeners = new Set();
let initialized = false;

function emit() {
  for (const listener of listeners) {
    listener(state);
  }
}

function setState(patch) {
  state = { ...state, ...patch };
  emit();
}

export function initPwaInstallListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const onBeforeInstallPrompt = (event) => {
    event.preventDefault();
    setState({ deferredPrompt: event });
  };

  const onAppInstalled = () => {
    setState({
      deferredPrompt: null,
      isInstalled: true,
    });
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = (ev) => {
      if (ev.matches) {
        setState({ isStandalone: true, deferredPrompt: null });
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onDisplayModeChange);
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(onDisplayModeChange);
    }
  }
}

export function getPwaInstallState() {
  initPwaInstallListeners();
  return state;
}

export function subscribePwaInstall(listener) {
  initPwaInstallListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissInstallBanner() {
  writeDismissed();
  setState({ dismissed: true });
}

export async function triggerInstallPrompt() {
  const promptEvent = state.deferredPrompt;
  if (!promptEvent || state.prompting) {
    return { outcome: 'unavailable' };
  }

  setState({ prompting: true });
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    const accepted = choice?.outcome === 'accepted';
    setState({
      deferredPrompt: null,
      prompting: false,
      isInstalled: accepted ? true : state.isInstalled,
    });
    return { outcome: choice?.outcome || 'dismissed' };
  } catch {
    setState({
      deferredPrompt: null,
      prompting: false,
    });
    return { outcome: 'error' };
  }
}

// Mulai tangkap beforeinstallprompt sedini mungkin saat modul dimuat
initPwaInstallListeners();
