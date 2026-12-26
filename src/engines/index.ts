import type { EngineId } from '../config.ts';
import type { EngineAdapter } from './types.ts';
import { ANYSEARCH } from './anysearch.ts';
import { BING_RSS } from './bing-rss.ts';
import { BING_HTML } from './bing-html.ts';
import { BAIDU_HTML } from './baidu-html.ts';
import { SOGOU_HTML } from './sogou-html.ts';
import { SO360_HTML } from './so360-html.ts';
import { TOUTIAO_HTML } from './toutiao-html.ts';
import { DDG_LITE } from './ddg-lite.ts';
import { DDG_HTML } from './ddg-html.ts';
import { SEARXNG } from './searxng.ts';
import { SEARXNG_PUBLIC } from './searxng-public.ts';

export const ENGINE_ADAPTERS: readonly EngineAdapter[] = [
  ANYSEARCH,
  BING_RSS,
  SEARXNG_PUBLIC,
  BING_HTML,
  BAIDU_HTML,
  SOGOU_HTML,
  SO360_HTML,
  TOUTIAO_HTML,
  DDG_HTML,
  DDG_LITE,
  SEARXNG,
];

export const ENGINE_BY_ID: ReadonlyMap<EngineId, EngineAdapter> = new Map(
  ENGINE_ADAPTERS.map((adapter) => [adapter.id, adapter]),
);
