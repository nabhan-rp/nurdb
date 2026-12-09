import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { AppProviders } from '@/components/AppProviders';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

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
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <body
        className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100 antialiased selection:bg-blue-600/20 selection:text-blue-700 dark:selection:bg-blue-500/30 dark:selection:text-blue-200"
        suppressHydrationWarning
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
