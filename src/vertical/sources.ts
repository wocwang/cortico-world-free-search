import type { FreeSearchConfigSection, HotSourceId, VerticalSourceId } from '../config.ts';
import { HOT_LABELS, VERTICAL_LABELS } from '../config.ts';
import type { EngineErrorClass, EngineHit } from '../engines/types.ts';
import { EngineFailure } from '../engines/types.ts';
import { browserHeaders, requestJson, requestText } from '../engines/http.ts';
import { looksBlocked, looksRelevant } from '../engines/html.ts';
import { EngineGate } from '../engines/runtime.ts';
import {
  parseBaiduHot,
  parseBilibiliHot,
  parseBilibiliHtml,
  parseMoegirl,
  parseTiebaJson,
  parseToutiaoHot,
  parseWikipediaJson,
  type HotItem,
} from './parse.ts';

export interface SourceFailure {
  kind: EngineErrorClass | 'config';
  message: string;
}

export interface VerticalOutcome {
  source: VerticalSourceId;
  hits: EngineHit[];
  failure?: SourceFailure;
  fromCache: boolean;
}

export interface HotOutcome {
  source: HotSourceId;
  items: HotItem[];
  failure?: SourceFailure;
  fromCache: boolean;
}

export interface FetchOptions {
  maxResults: number;
  timeoutMs: number;
  signal?: AbortSignal;
  proxyUrl?: string;
}

export type VerticalFetcher = (query: string, options: FetchOptions) => Promise<EngineHit[]>;
export type HotFetcher = (options: FetchOptions) => Promise<HotItem[]>;

const WIKI_UA = 'cortico-free-search/0.3 (https://github.com/wocwang/cortico-world-free-search)';

const VERTICAL_FETCHERS: Record<VerticalSourceId, VerticalFetcher> = {
  async bilibili(query, options) {
    const url = `https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`;
    const html = await requestText(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('B站返回反爬页面', 'bot-wall');
    const hits = parseBilibiliHtml(html, options.maxResults);
    return hits.length > 0 && !looksRelevant(query, hits) ? [] : hits;
  },
  async moegirl(query, options) {
    const url = `https://zh.moegirl.org.cn/index.php?search=${encodeURIComponent(query)}`;
    const html = await requestText(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    if (looksBlocked(html)) throw new EngineFailure('萌娘百科返回反爬页面', 'bot-wall');
    return parseMoegirl(html, url, options.maxResults);
  },
  async tieba(query, options) {
    const url = `https://tieba.baidu.com/mo/q/search/thread?word=${encodeURIComponent(query)}`;
    const json = await requestJson(url, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    const hits = parseTiebaJson(json, options.maxResults);
    return hits.length > 0 && !looksRelevant(query, hits) ? [] : hits;
  },
  async wikipedia(query, options) {
    const url = `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${options.maxResults}&format=json`;
    const json = await requestJson(url, { headers: { 'user-agent': WIKI_UA } }, options.timeoutMs, options.signal, 'scrape-global', options.proxyUrl);
    return parseWikipediaJson(json, options.maxResults);
  },
};

const HOT_FETCHERS: Record<HotSourceId, HotFetcher> = {
  async baidu(options) {
    const html = await requestText('https://top.baidu.com/board?tab=realtime', { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    return parseBaiduHot(html, options.maxResults);
  },
  async toutiao(options) {
    const json = await requestJson('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc', { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    return parseToutiaoHot(json, options.maxResults);
  },
  async bilibili(options) {
    const json = await requestJson(`https://api.bilibili.com/x/web-interface/popular?ps=${options.maxResults}`, { headers: browserHeaders('zh') }, options.timeoutMs, options.signal, 'scrape-cn', options.proxyUrl);
    return parseBilibiliHot(json, options.maxResults);
  },
};

const BOT_WALL_COOLDOWN_MS = 10 * 60 * 1000;
const QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const AUTH_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 60 * 1000;
const CACHE_LIMIT = 32;

export interface ContentRunnerDeps {
  now?: () => number;
  verticalFetchers?: Partial<Record<VerticalSourceId, VerticalFetcher>>;
  hotFetchers?: Partial<Record<HotSourceId, HotFetcher>>;
}

export class ContentRunner {
  private readonly now: () => number;
  private readonly verticalFetchers: Record<VerticalSourceId, VerticalFetcher>;
  private readonly hotFetchers: Record<HotSourceId, HotFetcher>;
  private readonly cooldown = new Map<string, { until: number; reason: string }>();
  private readonly cache = new Map<string, { at: number; value: unknown }>();
  private readonly gate = new EngineGate();

  constructor(deps: ContentRunnerDeps = {}) {
    this.now = deps.now ?? (() => Date.now());
    this.verticalFetchers = { ...VERTICAL_FETCHERS, ...deps.verticalFetchers };
    this.hotFetchers = { ...HOT_FETCHERS, ...deps.hotFetchers };
  }

  private readCache<T>(key: string, cfg: FreeSearchConfigSection): T | undefined {
    if (cfg.cacheMinutes <= 0) return undefined;
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (this.now() - entry.at > cfg.cacheMinutes * 60 * 1000) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  private writeCache(key: string, cfg: FreeSearchConfigSection, value: unknown): void {
    if (cfg.cacheMinutes <= 0) return;
    this.cache.delete(key);
    this.cache.set(key, { at: this.now(), value });
    while (this.cache.size > CACHE_LIMIT) {
      const first = this.cache.keys().next().value;
      if (first === undefined) break;
      this.cache.delete(first);
    }
  }

  private async execute<T>(
    key: string,
    limit: number,
    signal: AbortSignal | undefined,
    fetcher: () => Promise<T>,
  ): Promise<{ value?: T; failure?: SourceFailure }> {
    const now = this.now();
    const cool = this.cooldown.get(key);
    if (cool && cool.until > now) {
      return { failure: { kind: 'config', message: `冷却中：${cool.reason}` } };
    }
    try {
      const value = await this.gate.run(key, limit, signal, fetcher);
      this.cooldown.delete(key);
      return { value };
    } catch (error) {
      const failure: SourceFailure = error instanceof EngineFailure
        ? { kind: error.errorClass, message: error.message }
        : { kind: 'transient', message: error instanceof Error ? error.message : String(error) };
      if (!signal?.aborted) {
        const until = failure.kind === 'quota' ? now + QUOTA_COOLDOWN_MS
          : failure.kind === 'auth' ? now + AUTH_COOLDOWN_MS
            : failure.kind === 'bot-wall' ? now + BOT_WALL_COOLDOWN_MS
              : failure.kind === 'transient' ? now + TRANSIENT_COOLDOWN_MS
                : 0;
        if (until > 0) this.cooldown.set(key, { until, reason: failure.message });
      }
      return { failure };
    }
  }

  async vertical(
    source: VerticalSourceId,
    query: string,
    cfg: FreeSearchConfigSection,
    maxResults: number,
    signal?: AbortSignal,
  ): Promise<VerticalOutcome> {
    const base: VerticalOutcome = { source, hits: [], fromCache: false };
    if (cfg.vertical[source] !== true) {
      return { ...base, failure: { kind: 'config', message: `${VERTICAL_LABELS[source].zh} 已在配置里关闭` } };
    }
    const key = `v:${source}`;
    const cacheKey = [key, query, maxResults, cfg.proxyUrl.trim()].join('|');
    const cached = this.readCache<EngineHit[]>(cacheKey, cfg);
    if (cached) return { ...base, hits: cached, fromCache: true };
    const result = await this.execute(key, source === 'wikipedia' ? 2 : 1, signal, () => this.verticalFetchers[source](query, {
      maxResults,
      timeoutMs: cfg.timeoutMs,
      signal,
      proxyUrl: cfg.proxyUrl.trim() || undefined,
    }));
    if (result.failure) return { ...base, failure: result.failure };
    const hits = result.value ?? [];
    if (hits.length > 0) this.writeCache(cacheKey, cfg, hits);
    return { ...base, hits };
  }

  async hot(
    source: HotSourceId,
    cfg: FreeSearchConfigSection,
    maxResults: number,
    signal?: AbortSignal,
  ): Promise<HotOutcome> {
    const base: HotOutcome = { source, items: [], fromCache: false };
    if (cfg.hot[source] !== true) {
      return { ...base, failure: { kind: 'config', message: `${HOT_LABELS[source].zh} 已在配置里关闭` } };
    }
    const key = `h:${source}`;
    const cacheKey = [key, maxResults, cfg.proxyUrl.trim()].join('|');
    const cached = this.readCache<HotItem[]>(cacheKey, cfg);
    if (cached) return { ...base, items: cached, fromCache: true };
    const result = await this.execute(key, 1, signal, () => this.hotFetchers[source]({
      maxResults,
      timeoutMs: cfg.timeoutMs,
      signal,
      proxyUrl: cfg.proxyUrl.trim() || undefined,
    }));
    if (result.failure) return { ...base, failure: result.failure };
    const items = result.value ?? [];
    if (items.length > 0) this.writeCache(cacheKey, cfg, items);
    return { ...base, items };
  }
}
