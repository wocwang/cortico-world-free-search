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
import { ContentRunner } from '../src/vertical/sources.ts';
import { FakeHost } from './helpers/fake-host.ts';

let scratchDir: string;
beforeEach(() => { scratchDir = mkdtempSync(join(tmpdir(), 'free-search-world-')); });
afterEach(() => rmSync(scratchDir, { recursive: true, force: true }));

function worldWith(
  adapters: readonly EngineAdapter[],
  extra: Partial<FreeSearchConfigSection> = {},
  contentRunner?: ContentRunner,
): FreeSearchWorld {
  const engines = Object.fromEntries(
    ENGINE_IDS.map((id) => [id, adapters.some((adapter) => adapter.id === id)]),
  ) as unknown as FreeSearchEngineSwitches;
  return new FreeSearchWorld({
    cfg: { ...FREE_SEARCH_DEFAULTS, engines, ...extra },
    timezone: 'Asia/Shanghai',
    runner: new FreeSearchRunner({ adapters, now: () => 1_000 }),
    contentRunner: contentRunner ?? new ContentRunner({ now: () => 1_000 }),
  });
}

async function callTool(world: FreeSearchWorld, args: Record<string, unknown>, name = 'free_search') {
  const tool = world.tools().find((entry) => entry.name === name)!;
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
    expect(vars['free_search.availableEngines']).toContain('searxng-public');
    expect(vars['free_search.availableEngines']).not.toContain('（searxng）');
    expect(vars['free_search.availableEngines']).not.toContain('ddg-html');
    expect(vars['free_search.searchMode']).toContain('fallback');
    expect(vars['free_search.availableSources']).toContain('vertical_search');
    expect(vars['free_search.availableSources']).toContain('hot_list');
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

  it('工具包括 free_search、vertical_search、hot_list', () => {
    expect(FREE_SEARCH_TOOL_DECLS.map((tool) => tool.name)).toEqual(['free_search', 'vertical_search', 'hot_list']);
  });

  it('vertical_search 返回垂直结果并标来源', async () => {
    const content = new ContentRunner({
      now: () => 1_000,
      verticalFetchers: {
        bilibili: async () => [{ title: 'B站标题', url: 'https://www.bilibili.com/video/BV1', snippet: '播放 10万' }],
      },
    });
    const world = worldWith([], {}, content);
    const outcome = await callTool(world, { query: '哈基米', source: 'bilibili' }, 'vertical_search');
    expect(outcome.text).toContain('[bilibili] B站标题');
    expect(outcome.text).toContain('via: bilibili（B站视频）');
    expect(outcome.text.startsWith('以下为外部网页内容')).toBe(true);
  });

  it('vertical_search 来源关闭时明确失败', async () => {
    const world = worldWith([], { vertical: { ...FREE_SEARCH_DEFAULTS.vertical, tieba: false } });
    const outcome = await callTool(world, { query: 'q', source: 'tieba' }, 'vertical_search');
    expect(outcome.failed).toBe(true);
    expect(outcome.text).toMatch(/关闭/);
  });

  it('hot_list 返回热榜', async () => {
    const content = new ContentRunner({
      now: () => 1_000,
      hotFetchers: {
        baidu: async () => [{ title: '热搜一', url: 'https://www.baidu.com/s?wd=x', meta: '热度 100', desc: '描述' }],
      },
    });
    const world = worldWith([], {}, content);
    const outcome = await callTool(world, { source: 'baidu' }, 'hot_list');
    expect(outcome.text).toContain('[baidu] 热搜一');
    expect(outcome.text).toContain('热度 100');
    expect(outcome.text).toContain('via: baidu（百度热搜）');
    expect(outcome.text.startsWith('以下为外部热榜内容')).toBe(true);
  });

  it('hot_list 未知来源明确失败', async () => {
    const outcome = await callTool(worldWith([]), { source: 'weibo' }, 'hot_list');
    expect(outcome.failed).toBe(true);
    expect(outcome.text).toMatch(/未知的 source/);
  });
});
