import { NextRequest } from 'next/server';
import { PUBLIC_SITE_ORIGIN, buildChangelogRssXml } from '@/lib/public-changelog';

export async function GET(req: NextRequest) {
  const langParam = req.nextUrl.searchParams.get('lang');
  const lang = langParam === 'en' ? 'en' : 'id';
  const origin = req.nextUrl.origin || PUBLIC_SITE_ORIGIN;
  const xml = buildChangelogRssXml(origin, lang);

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
}
