import { NextRequest } from 'next/server';
import { buildSitemapXml, normalizeOrigin } from '@/lib/seo-llms';

export async function GET(req: NextRequest) {
  const origin = normalizeOrigin(req.nextUrl.origin);
  return new Response(buildSitemapXml(origin), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
