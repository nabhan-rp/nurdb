import { NextRequest } from 'next/server';
import {
  buildChangelogMarkdown,
  createMarkdownResponse,
  normalizeOrigin,
  parseLlmsLangMode,
} from '@/lib/seo-llms';

export async function GET(req: NextRequest) {
  const origin = normalizeOrigin(req.nextUrl.origin);
  const langMode = parseLlmsLangMode(req.nextUrl.searchParams.get('lang'));
  const markdown = buildChangelogMarkdown(origin, langMode);
  return createMarkdownResponse(markdown, `${origin}/changelog.md`);
}
