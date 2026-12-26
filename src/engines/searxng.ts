import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestJson } from './http.ts';
import { pushResult } from './html.ts';
import { searxTimeRange } from './time.ts';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function parseSearxng(json: unknown, maxResults: number): EngineHit[] {
  const results = isObject(json) ? json.results : undefined;
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(results) ? results : []) {
    if (!isObject(raw)) continue;
    pushResult(hits, seen, asString(raw.title), asString(raw.url), asString(raw.content));
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const SEARXNG: EngineAdapter = {
  id: 'searxng',
  async search(query, options) {
    const instance = (options.instance ?? '').trim().replace(/\/+$/, '');
    if (!instance) throw new EngineFailure('未配置 SearXNG 实例', 'parse');
    const safe = options.safeSearch === 'strict' ? '2' : options.safeSearch === 'moderate' ? '1' : '0';
    const language = options.language === 'zh' ? 'zh-CN' : 'en-US';
    const time = searxTimeRange(options.timeRange);
    const url = `${instance}/search?q=${encodeURIComponent(query)}&format=json&safesearch=${safe}&language=${language}${time ? `&time_range=${time}` : ''}`;
    const json = await requestJson(url, {}, options.timeoutMs, options.signal, 'instance', options.proxyUrl);
    return parseSearxng(json, options.maxResults);
  },
};
