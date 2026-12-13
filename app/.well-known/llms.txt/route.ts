import { NextRequest } from 'next/server';
import {
  buildLlmsIndexMarkdown,
  createMarkdownResponse,
  normalizeOrigin,
  parseLlmsLangMode,
} from '@/lib/seo-llms';

export async function GET(req: NextRequest) {
  const origin = normalizeOrigin(req.nextUrl.origin);
  const langMode = parseLlmsLangMode(req.nextUrl.searchParams.get('lang'));
  const markdown = buildLlmsIndexMarkdown(origin, langMode);
  return createMarkdownResponse(markdown, `${origin}/llms.txt`);
}
