import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolCallContext } from 'cortico/core/types.ts';
import { dryMountWorld, fakeWorldContext } from 'cortico/extensions/dry-mount.ts';
import { FREE_SEARCH } from '../src/definition.ts';
import { ENGINE_IDS, FREE_SEARCH_DEFAULTS, type FreeSearchConfigSection, type FreeSearchEngineSwitches } from '../src/config.ts';
import { FREE_SEARCH_TOOL_DECLS, FreeSearchWorld } from '../src/world.ts';
import { FreeSearchRunner } from '../src/search.ts';
import type { EngineAdapter } from '../src/engines/types.ts';
import { EngineFailure } from '../src/engines/types.ts';
import { FakeHost } from './helpers/fake-host.ts';

let scratchDir: string;
beforeEach(() => { scratchDir = mkdtempSync(join(tmpdir(), 'free-search-world-')); });
afterEach(() => rmSync(scratchDir, { recursive: true, force: true }));

function worldWith(adapters: readonly EngineAdapter[], extra: Partial<FreeSearchConfigSection> = {}): FreeSearchWorld {
  const engines = Object.fromEntries(
    ENGINE_IDS.map((id) => [id, adapters.some((adapter) => adapter.id === id)]),
  ) as unknown as FreeSearchEngineSwitches;
  return new FreeSearchWorld({
    cfg: { ...FREE_SEARCH_DEFAULTS, engines, ...extra },
    timezone: 'Asia/Shanghai',
    runner: new FreeSearchRunner({ adapters, now: () => 1_000 }),
  });
}

async function callTool(world: FreeSearchWorld, args: Record<string, unknown>) {
  const tool = world.tools().find((entry) => entry.name === 'free_search')!;
  const outcome = await tool.handler(args, {} as ToolCallContext);
  return typeof outcome === 'string' ? { text: outcome } : outcome;
}

describe('FreeSearch World', () => {
  it('干装载不报失败', async () => {
    const report = await dryMountWorld(FREE_SEARCH, { scratchDir });
    expect(report.failures).toEqual([]);
  });

  it('挂载时投一条 free-search.started 事件', async () => {
    const world = FREE_SEARCH.create(fakeWorldContext(FREE_SEARCH, { scratchDir }));
    const host = new FakeHost();
    await world.start(host);
    expect(host.events.map((event) => event.type)).toEqual(['free-search.started']);
    expect(host.events[0].origin).toBe('internal');
    await world.stop();
  });

  it('工具名是 free_search，不是内建的 web_search', () => {
    expect(FREE_SEARCH_TOOL_DECLS[0].name).toBe('free_search');
    const params = FREE_SEARCH_TOOL_DECLS[0].parameters as {
      properties: { engine: { enum: string[] } };
    };
    const enums = params.properties.engine.enum;
    expect(enums).toContain('anysearch');
    expect(enums).toContain('searxng');
    const timeParams = FREE_SEARCH_TOOL_DECLS[0].parameters as {
      properties: { time_range: { enum: string[] } };
    };
    expect(timeParams.properties.time_range.enum).toEqual(['any', 'day', 'week', 'month', 'year']);
  });

  it('环境提示词变量按配置现算', () => {
    const world = FREE_SEARCH.create(fakeWorldContext(FREE_SEARCH, { scratchDir }));
    const vars = world.envPromptVars() as Record<string, string>;
    expect(vars['free_search.availableEngines']).toContain('anysearch');
    expect(vars['free_search.availableEngines']).toContain('bing-rss');
    expect(vars['free_search.availableEngines']).not.toContain('searxng');
    expect(vars['free_search.searchMode']).toContain('fallback');
  });

  it('工具回执带引擎标记与 via', async () => {
    const world = worldWith([
      { id: 'anysearch', search: async () => [{ title: 'T', url: 'https://example.com/t', snippet: 'S' }] },
    ]);
    const outcome = await callTool(world, { query: 'q' });
    expect(outcome.text).toContain('[anysearch] T');
    expect(outcome.text).toContain('via: anysearch');
    expect(outcome.text.startsWith('以下为外部网页内容')).toBe(true);
  });

  it('multi 回执的 via 列出参与引擎', async () => {
    const world = worldWith([
      { id: 'anysearch', search: async () => [{ title: 'A', url: 'https://a', snippet: '' }] },
      { id: 'bing-rss', search: async () => [{ title: 'B', url: 'https://b', snippet: '' }] },
    ], { searchMode: 'multi' });
    const outcome = await callTool(world, { query: 'q' });
    expect(outcome.text).toContain('via: multi（anysearch、bing-rss）');
  });

  it('time_range 透传给引擎并写进回执', async () => {
    let captured = '';
    const world = worldWith([
      {
        id: 'anysearch',
        search: async (_query, options) => {
          captured = options.timeRange;
          return [{ title: 'A', url: 'https://a', snippet: '' }];
        },
      },
    ]);
    const outcome = await callTool(world, { query: 'q', time_range: 'week' });
    expect(captured).toBe('week');
    expect(outcome.text).toContain('time_range: week');
  });

  it('非法 time_range 明确失败', async () => {
    const outcome = await callTool(worldWith([]), { query: 'q', time_range: 'hour' });
    expect(outcome.failed).toBe(true);
    expect(outcome.text).toMatch(/time_range/);
  });

  it('全部失败时回执 failed', async () => {
    const world = worldWith([
      { id: 'anysearch', search: async () => { throw new EngineFailure('额度用尽', 'quota'); } },
    ]);
    const outcome = await callTool(world, { query: 'q' });
    expect(outcome.text).toContain('未找到结果');
    expect(outcome.failed).toBe(true);
  });

  it('显式关闭的引擎在回执里明确报错', async () => {
    const world = worldWith([]);
    const outcome = await callTool(world, { query: 'q', engine: 'searxng' });
    expect(outcome.failed).toBe(true);
    expect(outcome.text).toMatch(/关闭|实例/);
  });
});
