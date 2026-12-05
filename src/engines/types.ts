import type { EngineId, SafeSearch, TimeRange } from '../config.ts';

export interface EngineHit {
  title: string;
  url: string;
  snippet: string;
}

export type EngineErrorClass = 'quota' | 'auth' | 'bot-wall' | 'transient' | 'parse';

export class EngineFailure extends Error {
  readonly errorClass: EngineErrorClass;

  constructor(message: string, errorClass: EngineErrorClass) {
    super(message);
    this.name = 'EngineFailure';
    this.errorClass = errorClass;
  }
}

export interface EngineSearchOptions {
  maxResults: number;
  /** auto 已在编排层解析成 zh 或 en。 */
  language: 'zh' | 'en';
  safeSearch: SafeSearch;
  timeRange: TimeRange;
  /** 仅 searxng 使用。 */
  instance?: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface EngineAdapter {
  id: EngineId;
  search(query: string, options: EngineSearchOptions): Promise<EngineHit[]>;
}
