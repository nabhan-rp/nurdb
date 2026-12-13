import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsShell } from '@/components/docs/DocsShell';
import { JsonLdScript } from '@/components/JsonLdScript';
import { PUBLIC_DOCS } from '@/lib/public-docs';
import { getDocPageBySlug } from '@/lib/public-docs-engine';
import { SEO_OG_IMAGE_PATH, buildDocJsonLd } from '@/lib/seo-llms';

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
      title: 'Halaman Tidak Ditemukan',
      robots: { index: false, follow: false },
    };
  }
  const canonicalPath = `/docs/${page.slug}`;
  return {
    title: `${page.title.id} — Dokumentasi`,
    description: page.summary.id,
    keywords: page.keywords,
    alternates: {
      canonical: canonicalPath,
      types: {
        'text/markdown': `/docs/${page.slug}.md`,
      },
    },
    openGraph: {
      title: `${page.title.id} — Dokumentasi NurDB`,
      description: page.summary.id,
      url: canonicalPath,
      type: 'article',
      images: [{ url: SEO_OG_IMAGE_PATH, width: 1280, height: 720, alt: page.title.en }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${page.title.id} — Dokumentasi NurDB`,
      description: page.summary.id,
      images: [SEO_OG_IMAGE_PATH],
    },
  };
}

export default async function DocSlugPage({ params }: DocSlugPageProps) {
  const { slug } = await params;
  const page = getDocPageBySlug(slug);
  if (!page) {
    notFound();
  }
  return (
    <>
      <JsonLdScript data={buildDocJsonLd(page)} />
      <DocsShell page={page} />
    </>
  );
}
