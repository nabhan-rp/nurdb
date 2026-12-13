import { NextRequest } from 'next/server';
import {
  buildDocPageMarkdown,
  createMarkdownResponse,
  normalizeOrigin,
  parseLlmsLangMode,
} from '@/lib/seo-llms';

interface DocMarkdownRouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(req: NextRequest, context: DocMarkdownRouteContext) {
  const { slug } = await context.params;
  const cleanSlug = slug.replace(/\.md$/i, '');
  const origin = normalizeOrigin(req.nextUrl.origin);
  const langMode = parseLlmsLangMode(req.nextUrl.searchParams.get('lang'));
  const markdown = buildDocPageMarkdown(cleanSlug, origin, langMode);

  if (!markdown) {
    return new Response('# 404 — Documentation Chapter Not Found\n', {
      status: 404,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'X-Robots-Tag': 'noindex',
      },
    });
  }

  return createMarkdownResponse(markdown, `${origin}/docs/${cleanSlug}.md`);
}
