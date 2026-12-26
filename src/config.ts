import type { ConfigGroup } from 'cortico/core/types.ts';
import type { WorldSection } from 'cortico/world.ts';

/** World id。同时派生实例 id、事件 type、配置键 `worlds.<id>.*` 与 promptDoc key。 */
export const FREE_SEARCH_ID = 'free-search';
export const FREE_SEARCH_LABEL = '免费搜索';

export type EngineId =
  | 'anysearch'
  | 'bing-rss'
  | 'searxng-public'
  | 'bing-html'
  | 'baidu-html'
  | 'sogou-html'
  | 'so360-html'
  | 'toutiao-html'
  | 'ddg-html'
  | 'ddg-lite'
  | 'searxng';

export type VerticalSourceId = 'bilibili' | 'moegirl' | 'tieba' | 'wikipedia';
export type HotSourceId = 'baidu' | 'toutiao' | 'bilibili';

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
  'searxng-public',
  'bing-html',
  'baidu-html',
  'sogou-html',
  'so360-html',
  'toutiao-html',
  'ddg-html',
  'ddg-lite',
  'searxng',
];

export const ENGINE_IDS = [...ENGINE_PRIORITY];

export const ENGINE_LABELS: Record<EngineId, { zh: string; en: string }> = {
  anysearch: { zh: 'AnySearch', en: 'AnySearch' },
  'bing-rss': { zh: 'Bing RSS', en: 'Bing RSS' },
  'searxng-public': { zh: 'SearXNG 公共', en: 'SearXNG (public)' },
  'bing-html': { zh: 'Bing 网页', en: 'Bing HTML' },
  'baidu-html': { zh: '百度', en: 'Baidu' },
  'sogou-html': { zh: '搜狗', en: 'Sogou' },
  'so360-html': { zh: '360 搜索', en: '360 Search' },
  'toutiao-html': { zh: '今日头条', en: 'Toutiao' },
  'ddg-html': { zh: 'DuckDuckGo HTML', en: 'DuckDuckGo HTML' },
  'ddg-lite': { zh: 'DuckDuckGo Lite', en: 'DuckDuckGo Lite' },
  searxng: { zh: 'SearXNG（自建）', en: 'SearXNG (self-hosted)' },
};

export const ENGINE_FAMILY: Record<EngineId, EngineFamily> = {
  anysearch: 'structured',
  'bing-rss': 'structured',
  'searxng-public': 'instance',
  'bing-html': 'scrape-global',
  'baidu-html': 'scrape-cn',
  'sogou-html': 'scrape-cn',
  'so360-html': 'scrape-cn',
  'toutiao-html': 'scrape-cn',
  'ddg-html': 'scrape-global',
  'ddg-lite': 'scrape-global',
  searxng: 'instance',
};

export const VERTICAL_IDS: readonly VerticalSourceId[] = ['bilibili', 'moegirl', 'tieba', 'wikipedia'];

export const VERTICAL_LABELS: Record<VerticalSourceId, { zh: string; en: string }> = {
  bilibili: { zh: 'B站视频', en: 'Bilibili videos' },
  moegirl: { zh: '萌娘百科', en: 'Moegirlpedia' },
  tieba: { zh: '百度贴吧', en: 'Baidu Tieba' },
  wikipedia: { zh: '维基百科', en: 'Wikipedia' },
};

export const HOT_IDS: readonly HotSourceId[] = ['baidu', 'toutiao', 'bilibili'];

export const HOT_LABELS: Record<HotSourceId, { zh: string; en: string }> = {
  baidu: { zh: '百度热搜', en: 'Baidu Hot' },
  toutiao: { zh: '头条热榜', en: 'Toutiao Hot' },
  bilibili: { zh: 'B站热门', en: 'Bilibili Popular' },
};

export interface FreeSearchEngineSwitches {
  anysearch: boolean;
  'bing-rss': boolean;
  'searxng-public': boolean;
  'bing-html': boolean;
  'baidu-html': boolean;
  'sogou-html': boolean;
  'so360-html': boolean;
  'toutiao-html': boolean;
  'ddg-html': boolean;
  'ddg-lite': boolean;
  searxng: boolean;
}

export interface FreeSearchVerticalSwitches {
  bilibili: boolean;
  moegirl: boolean;
  tieba: boolean;
  wikipedia: boolean;
}

export interface FreeSearchHotSwitches {
  baidu: boolean;
  toutiao: boolean;
  bilibili: boolean;
}

export interface FreeSearchConfigSection extends WorldSection {
  enabled: boolean;
  searchMode: SearchMode;
  maxResults: number;
  engines: FreeSearchEngineSwitches;
  searxngInstance: string;
  searxngPublicInstance: string;
  proxyUrl: string;
  timeoutMs: number;
  totalBudgetMs: number;
  cacheMinutes: number;
  language: SearchLanguage;
  safeSearch: SafeSearch;
  vertical: FreeSearchVerticalSwitches;
  hot: FreeSearchHotSwitches;
}

export const DEFAULT_SEARXNG_PUBLIC_INSTANCE = 'https://searxng.world';

/** 默认开 8 家（含公共 SearXNG）；国外引擎与自建 SearXNG 默认关。 */
export const FREE_SEARCH_DEFAULTS: FreeSearchConfigSection = {
  enabled: false,
  searchMode: 'fallback',
  maxResults: 5,
  engines: {
    anysearch: true,
    'bing-rss': true,
    'searxng-public': true,
    'bing-html': true,
    'baidu-html': true,
    'sogou-html': true,
    'so360-html': true,
    'toutiao-html': true,
    'ddg-html': false,
    'ddg-lite': false,
    searxng: false,
  },
  searxngInstance: '',
  searxngPublicInstance: DEFAULT_SEARXNG_PUBLIC_INSTANCE,
  proxyUrl: '',
  timeoutMs: 8000,
  totalBudgetMs: 20000,
  cacheMinutes: 5,
  language: 'auto',
  safeSearch: 'moderate',
  vertical: {
    bilibili: true,
    moegirl: true,
    tieba: true,
    wikipedia: false,
  },
  hot: {
    baidu: true,
    toutiao: true,
    bilibili: true,
  },
};

const K = `worlds.${FREE_SEARCH_ID}`;

function engineProperty(id: EngineId, description: string) {
  return [`${K}.engines.${id}`, {
    type: 'boolean',
    title: `启用 ${ENGINE_LABELS[id].zh}`,
    description,
  }] as const;
}

function verticalProperty(id: VerticalSourceId, description: string) {
  return [`${K}.vertical.${id}`, {
    type: 'boolean',
    title: `启用 ${VERTICAL_LABELS[id].zh}`,
    description,
  }] as const;
}

function hotProperty(id: HotSourceId, description: string) {
  return [`${K}.hot.${id}`, {
    type: 'boolean',
    title: `启用 ${HOT_LABELS[id].zh}`,
    description,
  }] as const;
}

export const FREE_SEARCH_CONFIG_GROUP: ConfigGroup = {
  id: `world:${FREE_SEARCH_ID}`,
  owner: `world:${FREE_SEARCH_ID}`,
  schema: {
    type: 'object',
    title: '免费搜索',
    description: '不填 API key 的多引擎搜索；默认开 8 家（含公共 SearXNG），另带垂直站点与热榜工具。',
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
        title: 'SearXNG 自建实例',
        description: '自建实例地址，例 https://searx.example.com，末尾不带斜杠；为空时 searxng 不参与搜索。',
      },
      [`${K}.searxngPublicInstance`]: {
        type: 'string',
        title: 'SearXNG 公共实例',
        description: `公共实例地址，默认 ${DEFAULT_SEARXNG_PUBLIC_INSTANCE}；留空时 searxng-public 不参与搜索。`,
      },
      [`${K}.proxyUrl`]: {
        type: 'string',
        title: '代理地址',
        description: '留空直连；填 http://127.0.0.1:7890 之类的本地代理，所有搜索、垂直源与热榜请求都经它。国外引擎需要代理或系统 VPN。',
      },
      ...Object.fromEntries([
        engineProperty('anysearch', '匿名 JSON API，限速较低。'),
        engineProperty('bing-rss', 'Bing 公开 RSS，结构化结果；默认首选之一。'),
        engineProperty('searxng-public', '公共 SearXNG 的 JSON 接口，默认 searxng.world。'),
        engineProperty('bing-html', '抓取 Bing 网页结果，可能被反爬挡住。'),
        engineProperty('baidu-html', '抓取百度网页结果，可能被反爬挡住。'),
        engineProperty('sogou-html', '抓取搜狗网页结果，可能被反爬挡住。'),
        engineProperty('so360-html', '抓取 360 搜索结果，可能被反爬挡住。'),
        engineProperty('toutiao-html', '抓取今日头条搜索结果，可能被反爬挡住。'),
        engineProperty('ddg-html', 'DuckDuckGo HTML；国外源，需要代理或 VPN。'),
        engineProperty('ddg-lite', 'DuckDuckGo Lite；国外源，需要代理或 VPN。'),
        engineProperty('searxng', '自建 SearXNG 的 JSON 接口；需要先填实例地址。'),
      ]),
      ...Object.fromEntries([
        verticalProperty('bilibili', '在 B站搜视频，解析搜索结果页；会随页面改版失效。'),
        verticalProperty('moegirl', '萌娘百科词条与站内搜索；有频率限制，触发后冷却。'),
        verticalProperty('tieba', '百度贴吧搜索（移动端接口），返回帖子标题与摘要。'),
        verticalProperty('wikipedia', '中文维基百科 API；国外源，需要代理或 VPN。'),
      ]),
      ...Object.fromEntries([
        hotProperty('baidu', '百度热搜实时榜。'),
        hotProperty('toutiao', '今日头条热榜。'),
        hotProperty('bilibili', 'B站热门视频。'),
      ]),
    },
  },
};
