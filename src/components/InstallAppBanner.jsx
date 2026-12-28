import React, { useEffect, useState } from 'react';
import {
  dismissInstallBanner,
  getPwaInstallState,
  subscribePwaInstall,
  triggerInstallPrompt,
} from '../lib/pwaInstall';

export default function InstallAppBanner() {
  const [pwaState, setPwaState] = useState(() => getPwaInstallState());

  useEffect(() => {
    setPwaState(getPwaInstallState());
    return subscribePwaInstall(setPwaState);
  }, []);

  if (pwaState.isStandalone || pwaState.isInstalled || pwaState.dismissed) {
    return null;
  }

  const canPrompt = Boolean(pwaState.deferredPrompt);

  return (
    <aside
      className="install-banner"
      aria-label="Pasang aplikasi Cek Stok Gudang"
    >
      <div className="install-banner-main">
        <img
          src="/icons/icon-192.png"
          alt=""
          width="28"
          height="28"
          className="install-banner-icon"
          aria-hidden="true"
        />
        <div className="install-banner-copy">
          <strong className="install-banner-title">Pasang di Layar Utama</strong>
          <span className="install-banner-desc">
            {canPrompt
              ? 'Buka lebih cepat seperti aplikasi HP.'
              : 'Menu browser (⋮) → Install aplikasi.'}
          </span>
        </div>
      </div>

      <div className="install-banner-actions">
        {canPrompt && (
          <button
            type="button"
            className="btn btn-primary install-banner-btn"
            onClick={() => triggerInstallPrompt()}
            disabled={pwaState.prompting}
          >
            {pwaState.prompting ? 'Memproses…' : 'Install'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary install-banner-close"
          onClick={dismissInstallBanner}
          aria-label="Tutup banner install permanen"
        >
          Tutup
        </button>
      </div>
    </aside>
  );
}
