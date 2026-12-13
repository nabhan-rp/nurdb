import { NextRequest } from 'next/server';
import { buildAiTxt, normalizeOrigin } from '@/lib/seo-llms';

export async function GET(req: NextRequest) {
  const origin = normalizeOrigin(req.nextUrl.origin);
  return new Response(buildAiTxt(origin), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
      'X-Robots-Tag': 'index, follow',
      'X-Content-Type-Options': 'nosniff',
      Link: `<${origin}/llms.txt>; rel="alternate"; type="text/markdown"`,
    },
  });
}
