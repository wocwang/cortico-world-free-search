import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { extractDdgUrl, looksBlocked, looksRelevant, pushResult, stripTags } from './html.ts';
import { ddgDf } from './time.ts';

export function parseDdgLite(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const links = html.match(/<a[^>]*class=['"]result-link['"][^>]*>[\s\S]*?<\/a>/gi) ?? [];
  const snippets = html.match(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi) ?? [];
  for (let index = 0; index < links.length; index += 1) {
    const tag = links[index];
    const href = /href="([^"]*)"/i.exec(tag);
    const title = /class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/i.exec(tag);
    if (!href) continue;
    const snippetTag = snippets[index];
    const snippet = snippetTag ? stripTags(snippetTag.replace(/^[\s\S]*?class=['"]result-snippet['"][^>]*>/, '')) : '';
    pushResult(hits, seen, title?.[1] ?? '', extractDdgUrl(href[1]), snippet);
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const DDG_LITE: EngineAdapter = {
  id: 'ddg-lite',
  async search(query, options) {
    const adlt = options.safeSearch === 'strict' ? '1' : options.safeSearch === 'moderate' ? '0' : '-1';
    const df = ddgDf(options.timeRange);
    const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}&adlt=${adlt}${df ? `&df=${df}` : ''}`;
    const html = await requestText(url, { headers: browserHeaders(options.language) }, options.timeoutMs, options.signal, 'scrape-global', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('DuckDuckGo 返回反爬页面', 'bot-wall');
    const hits = parseDdgLite(html, options.maxResults);
    return hits.length > 0 && !looksRelevant(query, hits) ? [] : hits;
  },
};
