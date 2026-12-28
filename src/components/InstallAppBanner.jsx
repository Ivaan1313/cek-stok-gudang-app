import React, { useEffect, useState } from 'react';
import {
  dismissInstallBanner,
  getPwaInstallState,
  subscribePwaInstall,
  triggerInstallPrompt,
} from '../lib/pwaInstall';

export default function InstallAppBanner({ variant = 'app' }) {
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
      className={`install-banner install-banner-${variant}`}
      aria-label="Pasang aplikasi Cek Stok Gudang"
    >
      <div className="install-banner-main">
        <img
          src="/icons/icon-192.png"
          alt=""
          width="36"
          height="36"
          className="install-banner-icon"
          aria-hidden="true"
        />
        <div className="install-banner-copy">
          <strong className="install-banner-title">Install Aplikasi</strong>
          {canPrompt ? (
            <p className="install-banner-desc">
              Buka Cek Stok Gudang langsung dari layar utama HP.
            </p>
          ) : (
            <p className="install-banner-desc">
              Chrome Android: menu titik tiga (&#8942;) &gt; Install aplikasi /
              Tambahkan ke layar utama.
            </p>
          )}
        </div>
      </div>

      <div className="install-banner-actions">
        {canPrompt && (
          <button
            type="button"
            className="btn btn-primary install-banner-btn"
            onClick={() => {
              triggerInstallPrompt();
            }}
            disabled={pwaState.prompting}
          >
            {pwaState.prompting ? 'Memproses...' : 'Install Aplikasi'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary install-banner-close"
          onClick={dismissInstallBanner}
          aria-label="Tutup banner install aplikasi"
        >
          Tutup
        </button>
      </div>
    </aside>
  );
}
