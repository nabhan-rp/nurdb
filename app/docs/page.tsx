import type { Metadata } from 'next';
import { DocsShell } from '@/components/docs/DocsShell';
import { PUBLIC_DOCS } from '@/lib/public-docs';

export const metadata: Metadata = {
  title: 'Dokumentasi Publik — NurDB · vz.gay',
  description:
    'Dokumentasi lengkap NurDB: Quickstart, arsitektur 3-tingkat, REST API v1, SQL & JSON Path, Dialek Kustom, Studio 6 modul, Cabang CoW, kontainer .nur, dan IAM Tim.',
};

export default function DocsIndexPage() {
  return <DocsShell page={PUBLIC_DOCS[0]} />;
}
