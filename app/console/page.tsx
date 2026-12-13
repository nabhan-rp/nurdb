import type { Metadata } from 'next';
import { ConsoleDashboard } from '@/components/ConsoleDashboard';

export const metadata: Metadata = {
  title: 'Konsol Vault',
  description: 'Ruang kerja privat untuk mengelola project, vault database, kunci API, dan anggota tim NurDB.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function ConsolePage() {
  return <ConsoleDashboard />;
}
