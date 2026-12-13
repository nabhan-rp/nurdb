import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsShell } from '@/components/docs/DocsShell';
import { PUBLIC_DOCS } from '@/lib/public-docs';
import { getDocPageBySlug } from '@/lib/public-docs-engine';

interface DocSlugPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return PUBLIC_DOCS.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: DocSlugPageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = getDocPageBySlug(slug);
  if (!page) {
    return {
      title: 'Halaman Tidak Ditemukan — Dokumentasi NurDB',
    };
  }
  return {
    title: `${page.title.id} — Dokumentasi NurDB`,
    description: page.summary.id,
  };
}

export default async function DocSlugPage({ params }: DocSlugPageProps) {
  const { slug } = await params;
  const page = getDocPageBySlug(slug);
  if (!page) {
    notFound();
  }
  return <DocsShell page={page} />;
}
