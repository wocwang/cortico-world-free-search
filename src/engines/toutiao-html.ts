import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestText, browserHeaders } from './http.ts';
import { cleanTitle, looksBlocked, pushResult } from './html.ts';

/**
 * 头条的 SERP 是 JS 渲染的：页面里的 `<a>` 多是作者主页跳转，真正的结果藏在
 * 内嵌 JSON 的 `"title"` + `"item_source_url":"/group/<id>/"`（或旧版
 * `"article_url":"https://toutiao.com/group/<id>/"`）里。
 */
export function parseToutiaoHtml(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const decode = (value: string) =>
    cleanTitle(value.replace(/\\u003c\/?em\\u003e/gi, '').replace(/\\u002f/gi, '/').replace(/\\"/g, '"'));
  let match: RegExpExecArray | null;
  const forward = /"title":"((?:[^"\\]|\\.)*)"[\s\S]{0,3000}?"(?:article_url|item_source_url|seo_url)":"(?:https?:\/\/toutiao\.com\/group\/(\d+)\/|\/group\/(\d+)\/)"/g;
  while ((match = forward.exec(html)) !== null) {
    const id = match[2] ?? match[3];
    if (!id) continue;
    pushResult(hits, seen, decode(match[1]), `https://www.toutiao.com/group/${id}/`, '');
    if (hits.length >= maxResults) return hits;
  }
  const backward = /"(?:item_source_url|seo_url)":"\/group\/(\d+)\/"[\s\S]{0,3000}?"title":"((?:[^"\\]|\\.)*)"/g;
  while ((match = backward.exec(html)) !== null) {
    pushResult(hits, seen, decode(match[2]), `https://www.toutiao.com/group/${match[1]}/`, '');
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const TOUTIAO_HTML: EngineAdapter = {
  id: 'toutiao-html',
  async search(query, options) {
    const url = `https://so.toutiao.com/search?keyword=${encodeURIComponent(query)}`;
    const html = await requestText(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('头条返回反爬页面', 'bot-wall');
    return parseToutiaoHtml(html, options.maxResults);
  },
};
