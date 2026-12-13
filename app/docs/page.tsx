import type { Metadata } from 'next';
import { DocsShell } from '@/components/docs/DocsShell';
import { JsonLdScript } from '@/components/JsonLdScript';
import { PUBLIC_DOCS } from '@/lib/public-docs';
import { SEO_OG_IMAGE_PATH, buildDocJsonLd } from '@/lib/seo-llms';

export const metadata: Metadata = {
  title: 'Dokumentasi Publik & REST API v1',
  description:
    'Panduan lengkap NurDB: Quickstart, arsitektur 3-tingkat, REST API v1, SQL & JSON Path, Dialek Kustom, Studio 6 modul, Cabang CoW, .nur, dan IAM Tim.',
  alternates: {
    canonical: '/docs',
    types: {
      'text/markdown': '/docs/quickstart.md',
    },
  },
  openGraph: {
    title: 'Dokumentasi Publik & REST API v1 · NurDB',
    description:
      'Panduan lengkap NurDB: Quickstart, arsitektur 3-tingkat, REST API v1, SQL & JSON Path, Dialek Kustom, Studio 6 modul, Cabang CoW, .nur, dan IAM Tim.',
    url: '/docs',
    type: 'article',
    images: [{ url: SEO_OG_IMAGE_PATH, width: 1280, height: 720, alt: 'NurDB Public Documentation' }],
  },
};

export default function DocsIndexPage() {
  const starterPage = PUBLIC_DOCS[0];
  return (
    <>
      <JsonLdScript data={buildDocJsonLd(starterPage)} />
      <DocsShell page={starterPage} />
    </>
  );
}
