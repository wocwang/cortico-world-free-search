import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { looksBlocked, pushResult } from './html.ts';

export function parseSo360Html(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/<li\s+class="res-list/i).slice(1);
  for (const block of blocks) {
    const link = /<h3[^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!link) continue;
    const snippet = /<p\b[^>]*class="[^"]*res-desc[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(block)
      ?? /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    pushResult(hits, seen, link[2], link[1], snippet?.[1] ?? '');
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const SO360_HTML: EngineAdapter = {
  id: 'so360-html',
  async search(query, options) {
    const url = `https://www.so.com/s?q=${encodeURIComponent(query)}`;
    const html = await requestText(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('360 返回反爬页面', 'bot-wall');
    return parseSo360Html(html, options.maxResults);
  },
};
