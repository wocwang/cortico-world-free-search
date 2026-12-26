import type { EngineId, FreeSearchConfigSection, SafeSearch, TimeRange } from './config.ts';
import { ENGINE_FAMILY, ENGINE_PRIORITY } from './config.ts';
import { ENGINE_BY_ID } from './engines/index.ts';
import type { EngineAdapter, EngineErrorClass, EngineHit } from './engines/types.ts';
import { EngineFailure } from './engines/types.ts';
import { EngineGate } from './engines/runtime.ts';
import { normalizeUrl, similarTitle, siteKey } from './engines/url.ts';
import { EngineLedger, buildCheckpoints, type Checkpoint, type CoolingInfo } from './status.ts';

export type FailureKind = EngineErrorClass | 'config' | 'empty';

export interface FailureRecord {
  id: EngineId;
  kind: FailureKind;
  message: string;
}

export interface SearchOutcome {
  hits: Array<EngineHit & { engine: EngineId }>;
  usedEngine?: EngineId;
  failures: FailureRecord[];
  emptyEngines: EngineId[];
  attempted: EngineId[];
  cooling: EngineId[];
  fromCache: boolean;
  budgetExceeded: boolean;
}

export interface RunnerDeps {
  adapters?: readonly EngineAdapter[];
  now?: () => number;
  ledger?: EngineLedger;
}

const QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const AUTH_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const BOT_WALL_COOLDOWN_MS = 10 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 60 * 1000;
const MAX_SCRAPE_IN_MULTI = 3;
const CACHE_LIMIT = 32;

interface RunOneResult {
  hits: EngineHit[];
  ms: number;
  errorClass?: EngineErrorClass;
  message?: string;
  aborted?: boolean;
}

function resolveLanguage(cfg: FreeSearchConfigSection, query: string): 'zh' | 'en' {
  if (cfg.language === 'zh' || cfg.language === 'en') return cfg.language;
  return /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(query) ? 'zh' : 'en';
}

function dedupeKey(hit: EngineHit): string {
  return normalizeUrl(hit.url);
}

function interleave(
  runs: Array<{ id: EngineId; hits: EngineHit[] }>,
  maxResults: number,
): Array<EngineHit & { engine: EngineId }> {
  const lists = runs
    .filter((run) => run.hits.length > 0)
    .map((run) => ({ id: run.id, hits: [...run.hits] }));
  const merged: Array<EngineHit & { engine: EngineId }> = [];
  const seen = new Set<string>();
  const siteCounts = new Map<string, number>();
  const titles: string[] = [];
  const MAX_PER_SITE = 2;
  while (merged.length < maxResults && lists.some((list) => list.hits.length > 0)) {
    for (const list of lists) {
      if (merged.length >= maxResults) break;
      const hit = list.hits.shift();
      if (!hit) continue;
      const key = dedupeKey(hit);
      if (seen.has(key)) continue;
      const site = siteKey(hit.url);
      if ((siteCounts.get(site) ?? 0) >= MAX_PER_SITE) continue;
      if (titles.some((title) => similarTitle(title, hit.title))) continue;
      seen.add(key);
      siteCounts.set(site, (siteCounts.get(site) ?? 0) + 1);
      titles.push(hit.title);
      merged.push({ ...hit, engine: list.id });
    }
  }
  return merged;
}

function toFailure(error: unknown): { errorClass: EngineErrorClass; message: string } {
  if (error instanceof EngineFailure) return { errorClass: error.errorClass, message: error.message };
  return { errorClass: 'transient', message: error instanceof Error ? error.message : String(error) };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class FreeSearchRunner {
  readonly ledger: EngineLedger;
  private readonly adapters: ReadonlyMap<EngineId, EngineAdapter>;
  private readonly now: () => number;
  private readonly engineCooling = new Map<EngineId, CoolingInfo>();
  private readonly familyCooling = new Map<string, CoolingInfo>();
  private readonly cache = new Map<string, { at: number; hits: Array<EngineHit & { engine: EngineId }>; usedEngine?: EngineId }>();
  private readonly gate = new EngineGate();
  private lastUsed?: EngineId;

  constructor(deps: RunnerDeps = {}) {
    this.ledger = deps.ledger ?? new EngineLedger();
    this.now = deps.now ?? (() => Date.now());
    const adapters = deps.adapters ?? [...ENGINE_BY_ID.values()];
    this.adapters = new Map(adapters.map((adapter) => [adapter.id, adapter]));
  }

  coolingFor(id: EngineId, now = this.now()): CoolingInfo | undefined {
    const engine = this.engineCooling.get(id);
    const family = this.familyCooling.get(ENGINE_FAMILY[id]);
    const active = [engine, family].filter((entry): entry is CoolingInfo => Boolean(entry && entry.until > now));
    if (active.length === 0) return undefined;
    return active.reduce((latest, entry) => (entry.until > latest.until ? entry : latest));
  }

  checkpoints(cfg: FreeSearchConfigSection): Checkpoint[] {
    return buildCheckpoints(cfg, this.ledger, (id) => this.coolingFor(id), this.now());
  }

  get lastUsedEngine(): EngineId | undefined {
    return this.lastUsed;
  }

  private eligible(cfg: FreeSearchConfigSection): EngineId[] {
    return ENGINE_PRIORITY.filter((id) => {
      if (cfg.engines[id] !== true) return false;
      if (id === 'searxng' && cfg.searxngInstance.trim() === '') return false;
      if (id === 'searxng-public' && cfg.searxngPublicInstance.trim() === '') return false;
      return true;
    });
  }

  private isCooling(id: EngineId): boolean {
    return this.coolingFor(id) !== undefined;
  }

  private applyCooldown(id: EngineId, errorClass: EngineErrorClass): void {
    const now = this.now();
    const family = ENGINE_FAMILY[id];
    if (errorClass === 'bot-wall') {
      this.familyCooling.set(family, { until: now + BOT_WALL_COOLDOWN_MS, reason: '反爬拦截' });
      return;
    }
    if (errorClass === 'quota') {
      this.engineCooling.set(id, { until: now + QUOTA_COOLDOWN_MS, reason: '额度或限流' });
      return;
    }
    if (errorClass === 'auth') {
      this.engineCooling.set(id, { until: now + AUTH_COOLDOWN_MS, reason: '鉴权失败' });
      return;
    }
    if (errorClass === 'transient') {
      this.engineCooling.set(id, { until: now + TRANSIENT_COOLDOWN_MS, reason: '瞬时失败' });
    }
  }

  private cacheKey(query: string, cfg: FreeSearchConfigSection, explicit: EngineId | undefined, timeRange: TimeRange): string {
    return [
      cfg.searchMode,
      explicit ?? 'auto',
      query,
      cfg.maxResults,
      resolveLanguage(cfg, query),
      cfg.safeSearch,
      timeRange,
      cfg.searxngInstance.trim(),
      cfg.searxngPublicInstance.trim(),
    ].join('|');
  }

  private readCache(key: string, cfg: FreeSearchConfigSection): { hits: Array<EngineHit & { engine: EngineId }>; usedEngine?: EngineId } | undefined {
    if (cfg.cacheMinutes <= 0) return undefined;
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (this.now() - entry.at > cfg.cacheMinutes * 60 * 1000) {
      this.cache.delete(key);
      return undefined;
    }
    return entry;
  }

  private writeCache(key: string, cfg: FreeSearchConfigSection, hits: Array<EngineHit & { engine: EngineId }>, usedEngine?: EngineId): void {
    if (cfg.cacheMinutes <= 0 || hits.length === 0) return;
    this.cache.delete(key);
    this.cache.set(key, { at: this.now(), hits, usedEngine });
    while (this.cache.size > CACHE_LIMIT) {
      const first = this.cache.keys().next().value;
      if (first === undefined) break;
      this.cache.delete(first);
    }
  }

  private limitFor(id: EngineId): number {
    const family = ENGINE_FAMILY[id];
    return family === 'scrape-cn' || family === 'scrape-global' ? 1 : 2;
  }

  private async runOne(
    adapter: EngineAdapter,
    query: string,
    cfg: FreeSearchConfigSection,
    deadline: number,
    outerSignal: AbortSignal | undefined,
    timeRange: TimeRange,
  ): Promise<RunOneResult> {
    const language = resolveLanguage(cfg, query);
    const safeSearch: SafeSearch = cfg.safeSearch;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remaining = deadline - this.now();
      if (remaining <= 0) {
        return { hits: [], ms: 0, errorClass: 'transient', message: '整轮预算用尽' };
      }
      if (outerSignal?.aborted) return { hits: [], ms: 0, aborted: true };
      const started = this.now();
      try {
        const instance = adapter.id === 'searxng-public'
          ? cfg.searxngPublicInstance.trim() || undefined
          : cfg.searxngInstance.trim() || undefined;
        const hits = await this.gate.run(adapter.id, this.limitFor(adapter.id), outerSignal, () => adapter.search(query, {
          maxResults: cfg.maxResults,
          language,
          safeSearch,
          timeRange,
          instance,
          proxyUrl: cfg.proxyUrl.trim() || undefined,
          timeoutMs: Math.min(cfg.timeoutMs, remaining),
          signal: outerSignal,
        }));
        return { hits, ms: this.now() - started };
      } catch (error) {
        const failure = toFailure(error);
        if (outerSignal?.aborted) return { hits: [], ms: this.now() - started, aborted: true };
        if (failure.errorClass === 'transient' && attempt === 0 && deadline - this.now() > 300) {
          await delay(200);
          continue;
        }
        return {
          hits: [],
          ms: this.now() - started,
          errorClass: failure.errorClass,
          message: failure.message,
        };
      }
    }
    return { hits: [], ms: 0, errorClass: 'transient', message: '重试后仍失败' };
  }

  private record(id: EngineId, result: RunOneResult): void {
    const at = new Date(this.now()).toISOString();
    if (result.aborted) return;
    this.ledger.record([{
      id,
      hits: result.hits.length,
      ms: result.ms,
      errorClass: result.errorClass,
      error: result.message,
    }], at);
    if (result.errorClass) this.applyCooldown(id, result.errorClass);
  }

  async run(
    query: string,
    cfg: FreeSearchConfigSection,
    explicit?: EngineId,
    outerSignal?: AbortSignal,
    timeRange: TimeRange = 'any',
  ): Promise<SearchOutcome> {
    const base: SearchOutcome = {
      hits: [],
      failures: [],
      emptyEngines: [],
      attempted: [],
      cooling: [],
      fromCache: false,
      budgetExceeded: false,
    };
    const key = this.cacheKey(query, cfg, explicit, timeRange);
    const cached = explicit ? undefined : this.readCache(key, cfg);
    if (cached) {
      return { ...base, hits: cached.hits, usedEngine: cached.usedEngine, fromCache: true };
    }

    if (explicit) {
      if (cfg.engines[explicit] !== true) {
        return { ...base, failures: [{ id: explicit, kind: 'config', message: `${explicit} 已在配置里关闭` }] };
      }
      if (explicit === 'searxng' && cfg.searxngInstance.trim() === '') {
        return { ...base, failures: [{ id: explicit, kind: 'config', message: '未配置 SearXNG 实例' }] };
      }
      if (explicit === 'searxng-public' && cfg.searxngPublicInstance.trim() === '') {
        return { ...base, failures: [{ id: explicit, kind: 'config', message: '未配置公共 SearXNG 实例' }] };
      }
      const cool = this.coolingFor(explicit);
      if (cool) {
        return { ...base, failures: [{ id: explicit, kind: 'config', message: `冷却中：${cool.reason}` }] };
      }
      const adapter = this.adapters.get(explicit);
      if (!adapter) {
        return { ...base, failures: [{ id: explicit, kind: 'config', message: `没有 ${explicit} 的适配器` }] };
      }
      const result = await this.runOne(adapter, query, cfg, this.now() + cfg.totalBudgetMs, outerSignal, timeRange);
      this.record(explicit, result);
      if (result.hits.length > 0) {
        this.lastUsed = explicit;
        return { ...base, hits: result.hits.map((hit) => ({ ...hit, engine: explicit })), usedEngine: explicit, attempted: [explicit] };
      }
      return {
        ...base,
        attempted: [explicit],
        ...(result.errorClass
          ? { failures: [{ id: explicit, kind: result.errorClass, message: result.message ?? result.errorClass }] }
          : { emptyEngines: [explicit] }),
      };
    }

    const eligible = this.eligible(cfg);
    const available: EngineId[] = [];
    for (const id of eligible) {
      if (this.isCooling(id)) base.cooling.push(id);
      else available.push(id);
    }
    if (available.length === 0) {
      const detail = base.cooling.length > 0 ? `冷却中：${base.cooling.join('、')}` : '没有启用的搜索源';
      return { ...base, failures: [{ id: eligible[0] ?? 'anysearch', kind: 'config', message: detail }] };
    }

    const deadline = this.now() + cfg.totalBudgetMs;

    if (cfg.searchMode === 'multi') {
      const structured = available.filter((id) => {
        const family = ENGINE_FAMILY[id];
        return family === 'structured' || family === 'instance';
      });
      const scrapes = available.filter((id) => {
        const family = ENGINE_FAMILY[id];
        return family === 'scrape-cn' || family === 'scrape-global';
      });
      const chosen = [...structured, ...scrapes.slice(0, MAX_SCRAPE_IN_MULTI)];
      const runnable: EngineId[] = [];
      for (const id of chosen) {
        if (this.adapters.has(id)) runnable.push(id);
        else base.failures.push({ id, kind: 'config', message: `没有 ${id} 的适配器` });
      }
      const runs = await Promise.all(runnable.map(async (id) => ({
        id,
        ...(await this.runOne(this.adapters.get(id)!, query, cfg, deadline, outerSignal, timeRange)),
      })));
      const okRuns: Array<{ id: EngineId; hits: EngineHit[] }> = [];
      for (const run of runs) {
        base.attempted.push(run.id);
        const result: RunOneResult = { hits: run.hits, ms: run.ms, errorClass: run.errorClass, message: run.message };
        this.record(run.id, result);
        if (run.errorClass) {
          base.failures.push({ id: run.id, kind: run.errorClass, message: run.message ?? run.errorClass });
        } else if (run.hits.length === 0) {
          base.emptyEngines.push(run.id);
        } else {
          okRuns.push({ id: run.id, hits: run.hits });
        }
      }
      const merged = interleave(okRuns, cfg.maxResults);
      if (merged.length > 0) {
        this.lastUsed = merged[0]?.engine;
        this.writeCache(key, cfg, merged, merged[0]?.engine);
        return { ...base, hits: merged, usedEngine: merged[0]?.engine };
      }
      return base;
    }

    for (const id of available) {
      if (this.now() >= deadline) {
        base.budgetExceeded = true;
        break;
      }
      const adapter = this.adapters.get(id);
      if (!adapter) {
        base.failures.push({ id, kind: 'config', message: `没有 ${id} 的适配器` });
        continue;
      }
      const result = await this.runOne(adapter, query, cfg, deadline, outerSignal, timeRange);
      if (result.aborted) break;
      base.attempted.push(id);
      this.record(id, result);
      if (result.errorClass) {
        base.failures.push({ id, kind: result.errorClass, message: result.message ?? result.errorClass });
        continue;
      }
      if (result.hits.length === 0) {
        base.emptyEngines.push(id);
        continue;
      }
      const hits = result.hits.slice(0, cfg.maxResults).map((hit) => ({ ...hit, engine: id }));
      this.lastUsed = id;
      this.writeCache(key, cfg, hits, id);
      return { ...base, hits, usedEngine: id };
    }
    if (this.now() >= deadline) base.budgetExceeded = true;
    return base;
  }
}
