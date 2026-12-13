import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/components/AppProviders';
import { SEO_OG_IMAGE_PATH, normalizeOrigin } from '@/lib/seo-llms';

const SITE_ORIGIN = normalizeOrigin();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: 'NurDB — Multi-Model SQL & JSON Databases · vz.gay',
    template: '%s · NurDB',
  },
  description:
    'Basis data multi-model (SQL Relasional + JSON) dalam kontainer portabel .nur dengan isolasi 10 GB/vault, cabang CoW <50ms, dan REST API v1.',
  applicationName: 'NurDB',
  keywords: [
    'NurDB',
    'multi-model database',
    'SQL JSON database',
    'Copy-on-Write branching',
    'portable .nur container',
    'REST API database',
    'vz.gay',
  ],
  authors: [{ name: 'vz.gay', url: 'https://vz.gay' }],
  creator: 'vz.gay',
  publisher: 'PT Galeri Langkah Bahagia Yuwana',
  icons: {
    icon: '/favicon.svg',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    siteName: 'NurDB',
    title: 'NurDB — Multi-Model SQL & JSON Databases · vz.gay',
    description:
      'Satukan tabel relasional SQL dan dokumen JSON dalam satu kontainer portabel .nur dengan cabang instan <50ms, Auto-Expire TTL, dan IAM tim.',
    url: SITE_ORIGIN,
    locale: 'id_ID',
    alternateLocale: ['en_US'],
    type: 'website',
    images: [
      {
        url: SEO_OG_IMAGE_PATH,
        width: 1280,
        height: 720,
        alt: 'NurDB — Native Universal Rapid Databases',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NurDB — Multi-Model SQL & JSON Databases · vz.gay',
    description:
      'Multi-model SQL & JSON database vaults (.nur) with sub-50ms CoW branching, Auto-Expire TTL, and standard REST API v1.',
    images: [SEO_OG_IMAGE_PATH],
  },
  alternates: {
    canonical: '/',
    types: {
      'application/rss+xml': '/changelog/rss.xml',
      'application/feed+json': '/changelog.json',
      'text/markdown': '/llms.txt',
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
