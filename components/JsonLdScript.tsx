import React from 'react';

interface JsonLdScriptProps {
  data: Record<string, unknown>;
}

/**
 * Safely serializes Schema.org JSON-LD by escaping `<` to `\u003c`
 * so untrusted or dynamic strings can never break out of the script tag.
 */
export function JsonLdScript({ data }: JsonLdScriptProps) {
  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}
