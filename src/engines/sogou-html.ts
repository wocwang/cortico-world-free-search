import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { absoluteUrl, looksBlocked, pushResult } from './html.ts';

export function parseSogouHtml(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/<div[^>]+class="vrwrap"/i).slice(1);
  for (const block of blocks) {
    const link = /<h3[^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!link) continue;
    const snippet = /class="[^"]*(?:text-layout|space-txt|str-text)[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(block)
      ?? /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    pushResult(hits, seen, link[2], absoluteUrl(link[1], 'https://www.sogou.com'), snippet?.[1] ?? '');
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const SOGOU_HTML: EngineAdapter = {
  id: 'sogou-html',
  async search(query, options) {
    const url = `https://www.sogou.com/web?query=${encodeURIComponent(query)}`;
    const html = await requestText(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('搜狗返回反爬页面', 'bot-wall');
    return parseSogouHtml(html, options.maxResults);
  },
};
