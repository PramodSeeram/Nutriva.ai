'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getProfile, getStoredToken } from '@/lib/api';

export default function RootEntryPage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const token = getStoredToken();
      if (!token) {
        router.replace('/login');
        return;
      }
      try {
        const profile = await getProfile();
        if (!active) return;
        document.documentElement.setAttribute(
          'data-ui-mode',
          profile.ui_mode === 'simple' ? 'simple' : 'pro'
        );
        router.replace(profile.onboarded_at ? '/dashboard' : '/onboarding');
      } catch {
        if (!active) return;
        router.replace('/login');
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="min-h-screen bg-canvas flex items-center justify-center px-6">
      <div className="bento-card p-6 w-full max-w-sm text-center space-y-2">
        <p className="font-display text-2xl tracking-tight text-ink-primary">
          Nutriva.ai
        </p>
        <p className="text-sm text-ink-muted">Loading workspace</p>
      </div>
    </main>
  );
}
