import type { EngineAdapter } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestJson } from './http.ts';
import { parseSearxng } from './searxng.ts';
import { searxTimeRange } from './time.ts';

/** 公共 SearXNG 实例（默认 searxng.world），接口与自建实例相同。 */
export const SEARXNG_PUBLIC: EngineAdapter = {
  id: 'searxng-public',
  async search(query, options) {
    const instance = (options.instance ?? '').trim().replace(/\/+$/, '');
    if (!instance) throw new EngineFailure('未配置公共 SearXNG 实例', 'parse');
    const safe = options.safeSearch === 'strict' ? '2' : options.safeSearch === 'moderate' ? '1' : '0';
    const language = options.language === 'zh' ? 'zh-CN' : 'en-US';
    const time = searxTimeRange(options.timeRange);
    const url = `${instance}/search?q=${encodeURIComponent(query)}&format=json&safesearch=${safe}&language=${language}${time ? `&time_range=${time}` : ''}`;
    const json = await requestJson(url, {}, options.timeoutMs, options.signal, 'instance', options.proxyUrl);
    return parseSearxng(json, options.maxResults);
  },
};
