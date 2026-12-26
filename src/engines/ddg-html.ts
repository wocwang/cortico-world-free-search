import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { extractDdgUrl, looksBlocked, looksRelevant, pushResult } from './html.ts';
import { ddgDf } from './time.ts';

export function parseDdgHtml(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const links = [...html.matchAll(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  const snippets = [...html.matchAll(/<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)];
  for (let index = 0; index < links.length; index += 1) {
    const href = links[index][1] ?? '';
    const title = links[index][2] ?? '';
    const snippet = snippets[index]?.[1] ?? '';
    pushResult(hits, seen, title, extractDdgUrl(href), snippet);
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const DDG_HTML: EngineAdapter = {
  id: 'ddg-html',
  async search(query, options) {
    const kl = options.language === 'zh' ? 'cn-zh' : 'us-en';
    const df = ddgDf(options.timeRange);
    const kp = options.safeSearch === 'strict' ? '1' : options.safeSearch === 'off' ? '-2' : '-1';
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=${kl}&kp=${kp}${df ? `&df=${df}` : ''}`;
    const html = await requestText(url, { headers: browserHeaders(options.language) }, options.timeoutMs, options.signal, 'scrape-global', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('DuckDuckGo 返回反爬页面', 'bot-wall');
    const hits = parseDdgHtml(html, options.maxResults);
    return hits.length > 0 && !looksRelevant(query, hits) ? [] : hits;
  },
};
