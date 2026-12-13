import type { Metadata } from 'next';
import { ChangelogView } from '@/components/ChangelogView';

export const metadata: Metadata = {
  title: 'Changelog Publik — NurDB · vz.gay',
  description:
    'Catatan rilis resmi NurDB: fitur baru, peningkatan performa kueri, keamanan akses tim, serta feed publik RSS 2.0 dan JSON Feed.',
  alternates: {
    types: {
      'application/rss+xml': '/changelog/rss.xml',
      'application/feed+json': '/changelog.json',
    },
  },
};

export default function ChangelogPage() {
  return <ChangelogView />;
}
