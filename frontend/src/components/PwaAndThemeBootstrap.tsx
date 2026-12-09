'use client';

import { useEffect } from 'react';
import { getProfile } from '@/lib/api';

export function PwaAndThemeBootstrap() {
  useEffect(() => {
    const cachedMode = window.localStorage.getItem('nutriva_ui_mode');
    if (cachedMode === 'simple' || cachedMode === 'pro') {
      document.documentElement.setAttribute('data-ui-mode', cachedMode);
    }

    const token = window.localStorage.getItem('nutriva_access_token');
    if (token) {
      getProfile()
        .then((profile) => {
          const mode = profile.ui_mode === 'simple' ? 'simple' : 'pro';
          document.documentElement.setAttribute('data-ui-mode', mode);
          window.localStorage.setItem('nutriva_ui_mode', mode);
        })
        .catch(() => undefined);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  return null;
}
