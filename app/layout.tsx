import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/components/AppProviders';

export const metadata: Metadata = {
  title: 'NurDB — Native Universal Rapid Databases · vz.gay',
  description:
    'Basis data multi-model (Dokumen JSON + Relasional) berkecepatan tinggi dalam satu kontainer portabel (.nur) dengan isolasi multi-vault, branching instan, dan TTL otomatis.',
  icons: {
    icon: '/favicon.svg',
  },
  openGraph: {
    title: 'NurDB — Native Universal Rapid Databases · vz.gay',
    description:
      'Basis data multi-model (Dokumen JSON + Relasional) berkecepatan tinggi dalam satu kontainer portabel (.nur) untuk aplikasi modern di ekosistem vz.gay.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NurDB — Native Universal Rapid Databases · vz.gay',
    description:
      'Basis data multi-model (Dokumen JSON + Relasional) berkecepatan tinggi dalam kontainer portabel (.nur).',
  },
  alternates: {
    types: {
      'application/rss+xml': '/changelog/rss.xml',
      'application/feed+json': '/changelog.json',
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      data-scroll-behavior="smooth"
      className="dark"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
        />
      </head>
      <body
        className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100 antialiased selection:bg-blue-600/20 selection:text-blue-700 dark:selection:bg-blue-500/30 dark:selection:text-blue-200"
        suppressHydrationWarning
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
