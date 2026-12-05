import type { ConfigGroup } from 'cortico/core/types.ts';
import type { WorldSection } from 'cortico/world.ts';

/** World id。同时派生实例 id、事件 type、配置键 `worlds.<id>.*` 与 promptDoc key。 */
export const FREE_SEARCH_ID = 'free-search';
export const FREE_SEARCH_LABEL = '免费搜索';

export type EngineId =
  | 'anysearch'
  | 'bing-rss'
  | 'bing-html'
  | 'baidu-html'
  | 'sogou-html'
  | 'so360-html'
  | 'toutiao-html'
  | 'ddg-lite'
  | 'searxng';

export type SearchMode = 'fallback' | 'multi';
export type SearchLanguage = 'auto' | 'zh' | 'en';
export type SafeSearch = 'off' | 'moderate' | 'strict';
export type EngineFamily = 'structured' | 'scrape-cn' | 'scrape-global' | 'instance';
export type TimeRange = 'any' | 'day' | 'week' | 'month' | 'year';

export const TIME_RANGES: readonly TimeRange[] = ['any', 'day', 'week', 'month', 'year'];

export const TIME_RANGE_LABELS: Record<TimeRange, { zh: string; en: string }> = {
  any: { zh: '不限', en: 'Any time' },
  day: { zh: '一天内', en: 'Past day' },
  week: { zh: '一周内', en: 'Past week' },
  month: { zh: '一月内', en: 'Past month' },
  year: { zh: '一年内', en: 'Past year' },
};

/** 默认回退顺序；也是徽标与提示词里「可用引擎」的展示顺序。 */
export const ENGINE_PRIORITY: readonly EngineId[] = [
  'anysearch',
  'bing-rss',
  'bing-html',
  'baidu-html',
  'sogou-html',
  'so360-html',
  'toutiao-html',
  'ddg-lite',
  'searxng',
];

export const ENGINE_IDS = [...ENGINE_PRIORITY];

export const ENGINE_LABELS: Record<EngineId, { zh: string; en: string }> = {
  anysearch: { zh: 'AnySearch', en: 'AnySearch' },
  'bing-rss': { zh: 'Bing RSS', en: 'Bing RSS' },
  'bing-html': { zh: 'Bing 网页', en: 'Bing HTML' },
  'baidu-html': { zh: '百度', en: 'Baidu' },
  'sogou-html': { zh: '搜狗', en: 'Sogou' },
  'so360-html': { zh: '360 搜索', en: '360 Search' },
  'toutiao-html': { zh: '今日头条', en: 'Toutiao' },
  'ddg-lite': { zh: 'DuckDuckGo Lite', en: 'DuckDuckGo Lite' },
  searxng: { zh: 'SearXNG（自建）', en: 'SearXNG (self-hosted)' },
};

export const ENGINE_FAMILY: Record<EngineId, EngineFamily> = {
  anysearch: 'structured',
  'bing-rss': 'structured',
  'bing-html': 'scrape-global',
  'baidu-html': 'scrape-cn',
  'sogou-html': 'scrape-cn',
  'so360-html': 'scrape-cn',
  'toutiao-html': 'scrape-cn',
  'ddg-lite': 'scrape-global',
  searxng: 'instance',
};

export interface FreeSearchEngineSwitches {
  anysearch: boolean;
  'bing-rss': boolean;
  'bing-html': boolean;
  'baidu-html': boolean;
  'sogou-html': boolean;
  'so360-html': boolean;
  'toutiao-html': boolean;
  'ddg-lite': boolean;
  searxng: boolean;
}

export interface FreeSearchConfigSection extends WorldSection {
  enabled: boolean;
  searchMode: SearchMode;
  maxResults: number;
  engines: FreeSearchEngineSwitches;
  searxngInstance: string;
  timeoutMs: number;
  totalBudgetMs: number;
  cacheMinutes: number;
  language: SearchLanguage;
  safeSearch: SafeSearch;
}

/** 默认 7 家实测可用；ddg-lite 与 searxng 关。 */
export const FREE_SEARCH_DEFAULTS: FreeSearchConfigSection = {
  enabled: false,
  searchMode: 'fallback',
  maxResults: 5,
  engines: {
    anysearch: true,
    'bing-rss': true,
    'bing-html': true,
    'baidu-html': true,
    'sogou-html': true,
    'so360-html': true,
    'toutiao-html': true,
    'ddg-lite': false,
    searxng: false,
  },
  searxngInstance: '',
  timeoutMs: 8000,
  totalBudgetMs: 20000,
  cacheMinutes: 5,
  language: 'auto',
  safeSearch: 'moderate',
};

const K = `worlds.${FREE_SEARCH_ID}`;

function engineProperty(id: EngineId, description: string) {
  return [`${K}.engines.${id}`, {
    type: 'boolean',
    title: `启用 ${ENGINE_LABELS[id].zh}`,
    description,
  }] as const;
}

export const FREE_SEARCH_CONFIG_GROUP: ConfigGroup = {
  id: `world:${FREE_SEARCH_ID}`,
  owner: `world:${FREE_SEARCH_ID}`,
  schema: {
    type: 'object',
    title: '免费搜索',
    description: '不填 API key 的多引擎搜索；默认开实测可用的 7 家。',
    properties: {
      [`${K}.enabled`]: {
        type: 'boolean',
        title: '启用',
        description: '是否启用免费搜索世界。',
      },
      [`${K}.searchMode`]: {
        type: 'string',
        title: '搜索模式',
        enum: ['fallback', 'multi'],
        description: 'fallback：按顺序串行换家，拿到结果就停（默认）；multi：并发全部已启用家，合并去重。',
      },
      [`${K}.maxResults`]: {
        type: 'integer',
        title: '最大结果数',
        minimum: 1,
        maximum: 10,
        description: '一次搜索最多返回的条数。',
      },
      [`${K}.timeoutMs`]: {
        type: 'integer',
        title: '单家超时',
        minimum: 1000,
        maximum: 30000,
        multipleOf: 1000,
        'x-scale': 1000,
        'x-suffix': 's',
        description: '单家搜索请求的超时；超时按瞬时失败处理，重试一次。',
      },
      [`${K}.totalBudgetMs`]: {
        type: 'integer',
        title: '整轮预算',
        minimum: 3000,
        maximum: 60000,
        multipleOf: 1000,
        'x-scale': 1000,
        'x-suffix': 's',
        description: '一次工具调用的总时间上限；到点返回已有结果。',
      },
      [`${K}.cacheMinutes`]: {
        type: 'integer',
        title: '结果缓存',
        minimum: 0,
        maximum: 10,
        description: '相同查询在这个分钟数内命中内存缓存；0 关闭。',
      },
      [`${K}.language`]: {
        type: 'string',
        title: '搜索语言',
        enum: ['auto', 'zh', 'en'],
        description: 'auto 按查询里有没有中日韩字符判断；影响 Accept-Language 与部分引擎参数。',
      },
      [`${K}.safeSearch`]: {
        type: 'string',
        title: '安全搜索',
        enum: ['off', 'moderate', 'strict'],
        description: '只影响支持的引擎；不支持的忽略。',
      },
      [`${K}.searxngInstance`]: {
        type: 'string',
        title: 'SearXNG 实例',
        description: '自建实例地址，例 https://searx.example.com，末尾不带斜杠；为空时 searxng 不参与搜索。',
      },
      ...Object.fromEntries([
        engineProperty('anysearch', '匿名 JSON API，限速较低。'),
        engineProperty('bing-rss', 'Bing 公开 RSS，结构化结果；默认首选之一。'),
        engineProperty('bing-html', '抓取 Bing 网页结果，可能被反爬挡住。'),
        engineProperty('baidu-html', '抓取百度网页结果，可能被反爬挡住。'),
        engineProperty('sogou-html', '抓取搜狗网页结果，可能被反爬挡住。'),
        engineProperty('so360-html', '抓取 360 搜索结果，可能被反爬挡住。'),
        engineProperty('toutiao-html', '抓取今日头条搜索结果，可能被反爬挡住。'),
        engineProperty('ddg-lite', '抓取 DuckDuckGo Lite；本机网络实测超时，默认关。'),
        engineProperty('searxng', '自建 SearXNG 的 JSON 接口；需要先填实例地址。'),
      ]),
    },
  },
};
