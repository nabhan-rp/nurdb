import type { Metadata } from 'next';
import { LandingView } from '@/components/LandingView';
import { JsonLdScript } from '@/components/JsonLdScript';
import { SEO_OG_IMAGE_PATH, buildHomeJsonLd } from '@/lib/seo-llms';

export const metadata: Metadata = {
  title: 'NurDB — Multi-Model SQL & JSON Databases · vz.gay',
  description:
    'Bangun aplikasi lebih cepat dengan basis data multi-model (SQL + JSON) terisolasi hingga 10 GB/vault, cabang instan <50ms, dan kontainer portabel .nur.',
  alternates: {
    canonical: '/',
    types: {
      'text/markdown': '/llms.txt',
    },
  },
  openGraph: {
    title: 'NurDB — Multi-Model SQL & JSON Databases · vz.gay',
    description:
      'Bangun aplikasi lebih cepat dengan basis data multi-model (SQL + JSON) terisolasi hingga 10 GB/vault, cabang instan <50ms, dan kontainer portabel .nur.',
    url: '/',
    images: [{ url: SEO_OG_IMAGE_PATH, width: 1280, height: 720, alt: 'NurDB Multi-Model Database' }],
  },
};

export default function HomePage() {
  return (
    <>
      <JsonLdScript data={buildHomeJsonLd()} />
      <LandingView />
    </>
  );
}
