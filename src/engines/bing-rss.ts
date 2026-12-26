import type { EngineAdapter, EngineHit } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { pushResult, stripTags, looksRelevant } from './html.ts';
import { bingAgeFilter } from './time.ts';

function xmlTag(block: string, name: string): string {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i').exec(block);
  if (!match) return '';
  return match[1]
    .replace(/^\s*<!\[CDATA\[/i, '')
    .replace(/\]\]>\s*$/i, '')
    .trim();
}

export function parseBingRss(xml: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  for (const item of items) {
    const title = xmlTag(item, 'title');
    const link = xmlTag(item, 'link');
    const description = stripTags(xmlTag(item, 'description'));
    pushResult(hits, seen, title, link, description);
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const BING_RSS: EngineAdapter = {
  id: 'bing-rss',
  async search(query, options) {
    const qft = bingAgeFilter(options.timeRange);
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=${options.maxResults}${qft ? `&qft=${encodeURIComponent(qft)}` : ''}`;
    const xml = await requestText(url, { headers: browserHeaders(options.language) }, options.timeoutMs, options.signal, 'structured', options.proxyUrl);
    const hits = parseBingRss(xml, options.maxResults);
    return hits.length > 0 && !looksRelevant(query, hits) ? [] : hits;
  },
};
