import type { EngineAdapter, EngineHit } from './types.ts';
import { EngineFailure } from './types.ts';
import { requestJson } from './http.ts';
import { pushResult } from './html.ts';

const ENDPOINT = 'https://api.anysearch.com/v1/search';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function pickPath(root: unknown, ...path: readonly string[]): unknown {
  let current: unknown = root;
  for (const segment of path) {
    if (!isObject(current)) return undefined;
    current = current[segment];
  }
  return current;
}

export function parseAnysearch(json: unknown, maxResults: number): EngineHit[] {
  const code = pickPath(json, 'code');
  if (code !== undefined && code !== null && String(code) !== '0') {
    throw new EngineFailure(`AnySearch 返回 code ${String(code)}`, 'transient');
  }
  const list = pickPath(json, 'data', 'results') ?? pickPath(json, 'results') ?? pickPath(json, 'items');
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  for (const raw of asArray(list)) {
    if (!isObject(raw)) continue;
    pushResult(hits, seen, asString(raw.title), asString(raw.url), asString(raw.snippet) || asString(raw.content));
    if (hits.length >= maxResults) break;
  }
  return hits;
}

export const ANYSEARCH: EngineAdapter = {
  id: 'anysearch',
  async search(query, options) {
    const json = await requestJson(
      ENDPOINT,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, max_results: options.maxResults }),
      },
      options.timeoutMs,
      options.signal,
      'structured',
      options.proxyUrl,
    );
    return parseAnysearch(json, options.maxResults);
  },
};
