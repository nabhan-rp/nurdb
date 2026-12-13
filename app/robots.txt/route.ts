import { NextRequest } from 'next/server';
import { buildRobotsTxt, normalizeOrigin } from '@/lib/seo-llms';

export async function GET(req: NextRequest) {
  const origin = normalizeOrigin(req.nextUrl.origin);
  return new Response(buildRobotsTxt(origin), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
