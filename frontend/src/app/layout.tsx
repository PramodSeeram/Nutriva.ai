import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { PwaAndThemeBootstrap } from '@/components/PwaAndThemeBootstrap';

// All fonts are self-hosted from @fontsource so builds never fetch from Google.
const barlow = localFont({
  src: [
    { path: '../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-500-normal.woff2', weight: '500' },
    { path: '../../node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2', weight: '600' },
  ],
  variable: '--font-display',
  display: 'swap',
});

// Doto: open-source (OFL) dot-matrix face in the Nothing Ndot style; Ndot itself isn't licensed for reuse.
const doto = localFont({
  src: '../../node_modules/@fontsource-variable/doto/files/doto-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-dot',
  display: 'swap',
});

const jakarta = localFont({
  src: '../../node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2',
  weight: '200 800',
  variable: '--font-sans',
  display: 'swap',
});

const jetbrains = localFont({
  src: '../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  weight: '100 800',
  variable: '--font-mono',
  display: 'swap',
});

const notoTelugu = localFont({
  src: '../../node_modules/@fontsource-variable/noto-sans-telugu/files/noto-sans-telugu-telugu-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-telugu',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Nutriva.ai — Precision Strength, Nutrition & Family Health Coach',
  description:
    'Private family & lifter AI health, mixed lbs/kg strength tracker, and clinical Indian nutrition coach.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Nutriva.ai',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#2b2a2e',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-ui-mode="pro"
      className={`${barlow.variable} ${doto.variable} ${jakarta.variable} ${jetbrains.variable} ${notoTelugu.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink-primary antialiased selection:bg-accent-primary selection:text-accent-onPrimary">
        <PwaAndThemeBootstrap />
        {children}
      </body>
    </html>
  );
}
