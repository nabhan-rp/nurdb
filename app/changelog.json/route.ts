import { NextRequest } from 'next/server';
import { PUBLIC_SITE_ORIGIN, buildChangelogJsonFeed } from '@/lib/public-changelog';

export async function GET(req: NextRequest) {
  const langParam = req.nextUrl.searchParams.get('lang');
  const lang = langParam === 'en' ? 'en' : 'id';
  const origin = req.nextUrl.origin || PUBLIC_SITE_ORIGIN;
  const payload = buildChangelogJsonFeed(origin, lang);

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/feed+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
}
