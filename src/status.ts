import type { EngineId, FreeSearchConfigSection } from './config.ts';
import { ENGINE_LABELS } from './config.ts';
import type { EngineErrorClass } from './engines/types.ts';

export interface LedgerEntry {
  calls: number;
  ok: number;
  empty: number;
  fail: number;
  totalMs: number;
  lastAt: string;
  lastErrorClass?: EngineErrorClass;
  lastError?: string;
}

export interface LedgerRecord {
  id: EngineId;
  hits: number;
  ms: number;
  errorClass?: EngineErrorClass;
  error?: string;
}

export class EngineLedger {
  private readonly entries = new Map<EngineId, LedgerEntry>();

  record(records: readonly LedgerRecord[], at: string): void {
    for (const record of records) {
      const entry = this.entries.get(record.id) ?? {
        calls: 0,
        ok: 0,
        empty: 0,
        fail: 0,
        totalMs: 0,
        lastAt: at,
      };
      entry.calls += 1;
      entry.totalMs += Math.max(0, record.ms);
      entry.lastAt = at;
      if (record.errorClass) {
        entry.fail += 1;
        entry.lastErrorClass = record.errorClass;
        entry.lastError = record.error;
      } else if (record.hits > 0) {
        entry.ok += 1;
        entry.lastErrorClass = undefined;
        entry.lastError = undefined;
      } else {
        entry.empty += 1;
        entry.lastErrorClass = undefined;
        entry.lastError = undefined;
      }
      this.entries.set(record.id, entry);
    }
  }

  get(id: EngineId): LedgerEntry | undefined {
    return this.entries.get(id);
  }

  get size(): number {
    return this.entries.size;
  }

  avgMs(id: EngineId): number {
    const entry = this.entries.get(id);
    return entry && entry.calls > 0 ? Math.round(entry.totalMs / entry.calls) : 0;
  }
}

export type CheckpointState = 'ready' | 'anonymous' | 'cooling' | 'off' | 'failed';

export const CHECK_LABEL: Record<CheckpointState, string> = {
  ready: '可用',
  anonymous: '匿名可用',
  cooling: '冷却中',
  off: '已关闭',
  failed: '上次失败',
};

export interface Checkpoint {
  id: EngineId;
  label: string;
  state: CheckpointState;
  reason: string;
  lastAt?: string;
}

export interface CoolingInfo {
  until: number;
  reason: string;
}

export function buildCheckpoints(
  cfg: FreeSearchConfigSection,
  ledger: EngineLedger,
  cooling: (id: EngineId) => CoolingInfo | undefined,
  now: number,
): Checkpoint[] {
  return (Object.keys(cfg.engines) as EngineId[]).map((id) => {
    const enabled = cfg.engines[id] === true;
    const needsInstance = (id === 'searxng' && cfg.searxngInstance.trim() === '')
      || (id === 'searxng-public' && cfg.searxngPublicInstance.trim() === '');
    const cool = enabled && !needsInstance ? cooling(id) : undefined;
    const entry = ledger.get(id);
    const avgText = entry ? `，均 ${ledger.avgMs(id)}ms` : '';
    let state: CheckpointState;
    let reason: string;
    if (!enabled) {
      state = 'off';
      reason = '配置里关闭';
    } else if (needsInstance) {
      state = 'off';
      reason = id === 'searxng-public' ? '未填公共 SearXNG 实例' : '未填 SearXNG 实例';
    } else if (cool && cool.until > now) {
      state = 'cooling';
      reason = `${cool.reason}，剩 ${Math.ceil((cool.until - now) / 1000)} 秒`;
    } else if (entry?.lastErrorClass) {
      state = 'failed';
      reason = `${entry.lastError ?? entry.lastErrorClass}${avgText}`;
    } else if (id === 'anysearch') {
      state = 'anonymous';
      reason = entry ? `匿名额度，上次可用${avgText}` : '匿名额度';
    } else {
      state = 'ready';
      reason = entry ? `上次可用${avgText}` : '尚未调用';
    }
    return {
      id,
      label: ENGINE_LABELS[id].zh,
      state,
      reason,
      ...(entry ? { lastAt: entry.lastAt } : {}),
    };
  });
}
