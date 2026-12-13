import type { Metadata } from 'next';
import { ChangelogView } from '@/components/ChangelogView';
import { JsonLdScript } from '@/components/JsonLdScript';
import { SEO_OG_IMAGE_PATH, buildChangelogJsonLd } from '@/lib/seo-llms';

export const metadata: Metadata = {
  title: 'Changelog Publik & Catatan Rilis',
  description:
    'Catatan rilis resmi NurDB: fitur baru, peningkatan performa kueri, keamanan akses tim, serta feed publik RSS 2.0, JSON Feed, dan Markdown.',
  alternates: {
    canonical: '/changelog',
    types: {
      'application/rss+xml': '/changelog/rss.xml',
      'application/feed+json': '/changelog.json',
      'text/markdown': '/changelog.md',
    },
  },
  openGraph: {
    title: 'Changelog Publik & Catatan Rilis · NurDB',
    description:
      'Ikuti setiap pembaruan fitur, peningkatan performa kueri, dan keamanan akses pada ekosistem NurDB.',
    url: '/changelog',
    type: 'website',
    images: [{ url: SEO_OG_IMAGE_PATH, width: 1280, height: 720, alt: 'NurDB Public Changelog' }],
  },
};

export default function ChangelogPage() {
  return (
    <>
      <JsonLdScript data={buildChangelogJsonLd()} />
      <ChangelogView />
    </>
  );
}
