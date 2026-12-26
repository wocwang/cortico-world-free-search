import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { looksBlocked, looksRelevant, pushResult } from './html.ts';
import { bingAgeFilter } from './time.ts';

export function parseBingHtml(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/<li\s+class="b_algo"/i).slice(1);
  for (const block of blocks) {
    const link = /<h2[^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!link) continue;
    const snippet = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    pushResult(hits, seen, link[2], link[1], snippet?.[1] ?? '');
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const BING_HTML: EngineAdapter = {
  id: 'bing-html',
  async search(query, options) {
    const lang = options.language === 'zh' ? 'zh-CN' : 'en-US';
    const qft = bingAgeFilter(options.timeRange);
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=20&setlang=${lang}${qft ? `&qft=${encodeURIComponent(qft)}` : ''}`;
    const html = await requestText(url, { headers: browserHeaders(options.language) }, options.timeoutMs, options.signal, 'scrape-global', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('Bing 返回反爬页面', 'bot-wall');
    const hits = parseBingHtml(html, options.maxResults);
    return hits.length > 0 && !looksRelevant(query, hits) ? [] : hits;
  },
};
