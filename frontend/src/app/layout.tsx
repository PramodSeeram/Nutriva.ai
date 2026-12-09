import type { Metadata, Viewport } from 'next';
import {
  Barlow_Condensed,
  DotGothic16,
  JetBrains_Mono,
  Noto_Sans_Telugu,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import './globals.css';
import { PwaAndThemeBootstrap } from '@/components/PwaAndThemeBootstrap';

const barlow = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-display',
  display: 'swap',
});

const dotGothic = DotGothic16({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-dot',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

const notoTelugu = Noto_Sans_Telugu({
  subsets: ['telugu'],
  weight: ['400', '500', '600'],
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
  themeColor: '#070803',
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
      className={`${barlow.variable} ${dotGothic.variable} ${jakarta.variable} ${jetbrains.variable} ${notoTelugu.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink-primary antialiased selection:bg-accent-primary selection:text-accent-onPrimary">
        <PwaAndThemeBootstrap />
        {children}
      </body>
    </html>
  );
}
