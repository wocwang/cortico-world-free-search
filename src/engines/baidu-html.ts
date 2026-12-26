import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { absoluteUrl, looksBlocked, pushResult } from './html.ts';

export function parseBaiduHtml(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const blocks = html.split(/<div[^>]+class="result[\s"]/i).slice(1);
  for (const block of blocks) {
    const mu = /\bmu="([^"]+)"/i.exec(block);
    const link = /<h3[^>]*>[\s\S]*?<a\b[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!link && !mu) continue;
    const snippet = /class="[^"]*content-right[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(block);
    const url = mu?.[1] ?? absoluteUrl(link?.[1] ?? '', 'https://www.baidu.com');
    pushResult(hits, seen, link?.[2] ?? mu?.[1] ?? '', url, snippet?.[1] ?? '');
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const BAIDU_HTML: EngineAdapter = {
  id: 'baidu-html',
  async search(query, options) {
    const url = `https://www.baidu.com/s?wd=${encodeURIComponent(query)}&rn=20`;
    const html = await requestText(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('百度返回反爬页面', 'bot-wall');
    return parseBaiduHtml(html, options.maxResults);
  },
};
