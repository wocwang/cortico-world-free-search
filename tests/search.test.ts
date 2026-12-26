import { describe, expect, it } from 'vitest';
import {
  ENGINE_IDS,
  FREE_SEARCH_DEFAULTS,
  type EngineId,
  type FreeSearchConfigSection,
  type FreeSearchEngineSwitches,
} from '../src/config.ts';
import { FreeSearchRunner } from '../src/search.ts';
import type { EngineAdapter, EngineHit } from '../src/engines/types.ts';
import { EngineFailure } from '../src/engines/types.ts';

function makeCfg(enabled: readonly EngineId[], extra: Partial<FreeSearchConfigSection> = {}): FreeSearchConfigSection {
  const engines = Object.fromEntries(ENGINE_IDS.map((id) => [id, enabled.includes(id)])) as unknown as FreeSearchEngineSwitches;
  return { ...FREE_SEARCH_DEFAULTS, engines, ...extra };
}

function hit(title: string, url: string): EngineHit {
  return { title, url, snippet: `${title} snippet` };
}

function adapter(id: EngineId, impl: () => Promise<EngineHit[]>): EngineAdapter {
  return { id, search: impl };
}

describe('FreeSearchRunner', () => {
  it('fallback 跳过额度失败，用下一家', async () => {
    const runner = new FreeSearchRunner({
      adapters: [
        adapter('anysearch', async () => { throw new EngineFailure('额度用尽', 'quota'); }),
        adapter('bing-rss', async () => [hit('R', 'https://example.com/r')]),
      ],
      now: () => 1_000,
    });
    const outcome = await runner.run('q', makeCfg(['anysearch', 'bing-rss']));
    expect(outcome.usedEngine).toBe('bing-rss');
    expect(outcome.failures[0]?.kind).toBe('quota');
    expect(outcome.hits).toHaveLength(1);
  });

  it('额度失败后该家进入冷却，第二次不再调用', async () => {
    let calls = 0;
    const runner = new FreeSearchRunner({
      adapters: [adapter('anysearch', async () => { calls += 1; throw new EngineFailure('额度用尽', 'quota'); })],
      now: () => 1_000,
    });
    const cfg = makeCfg(['anysearch']);
    await runner.run('q1', cfg);
    const second = await runner.run('q2', cfg);
    expect(calls).toBe(1);
    expect(second.failures[0]?.message).toMatch(/冷却中/);
  });

  it('multi 按引擎轮转取结果并去重', async () => {
    const runner = new FreeSearchRunner({
      adapters: [
        adapter('anysearch', async () => [hit('A1', 'https://a/1'), hit('A2', 'https://a/2')]),
        adapter('bing-rss', async () => [hit('B1', 'https://b/1'), hit('A1 dup', 'https://a/1')]),
      ],
      now: () => 1_000,
    });
    const outcome = await runner.run('q', makeCfg(['anysearch', 'bing-rss'], { searchMode: 'multi', maxResults: 3 }));
    expect(outcome.hits.map((entry) => entry.title)).toEqual(['A1', 'B1', 'A2']);
    expect(new Set(outcome.hits.map((entry) => entry.url)).size).toBe(3);
  });

  it('相同查询命中缓存，不再调用引擎', async () => {
    let calls = 0;
    const runner = new FreeSearchRunner({
      adapters: [adapter('anysearch', async () => { calls += 1; return [hit('A', 'https://a')]; })],
      now: () => 1_000,
    });
    const cfg = makeCfg(['anysearch']);
    await runner.run('same', cfg);
    const second = await runner.run('same', cfg);
    expect(calls).toBe(1);
    expect(second.fromCache).toBe(true);
    expect(second.hits).toHaveLength(1);
  });

  it('全部关闭时给配置失败', async () => {
    const runner = new FreeSearchRunner({ adapters: [], now: () => 1_000 });
    const outcome = await runner.run('q', makeCfg([]));
    expect(outcome.failures[0]?.kind).toBe('config');
    expect(outcome.hits).toHaveLength(0);
  });

  it('显式指定已关闭的引擎时明确报错', async () => {
    const runner = new FreeSearchRunner({
      adapters: [adapter('bing-rss', async () => [hit('B', 'https://b')])],
      now: () => 1_000,
    });
    const outcome = await runner.run('q', makeCfg(['bing-rss']), 'anysearch');
    expect(outcome.failures[0]?.kind).toBe('config');
    expect(outcome.failures[0]?.message).toMatch(/关闭/);
  });

  it('所有家都返回空时记 empty，不记失败', async () => {
    const runner = new FreeSearchRunner({
      adapters: [
        adapter('anysearch', async () => []),
        adapter('bing-rss', async () => []),
      ],
      now: () => 1_000,
    });
    const outcome = await runner.run('q', makeCfg(['anysearch', 'bing-rss']));
    expect(outcome.failures).toHaveLength(0);
    expect(outcome.emptyEngines).toEqual(['anysearch', 'bing-rss']);
  });

  it('multi 同一站点最多两条', async () => {
    const runner = new FreeSearchRunner({
      adapters: [
        adapter('anysearch', async () => [
          hit('A1', 'https://a/1'),
          hit('A2', 'https://a/2'),
          hit('A3', 'https://a/3'),
        ]),
        adapter('bing-rss', async () => [hit('B1', 'https://b/1')]),
      ],
      now: () => 1_000,
    });
    const outcome = await runner.run('q', makeCfg(['anysearch', 'bing-rss'], { searchMode: 'multi', maxResults: 4 }));
    expect(outcome.hits.map((entry) => entry.title)).toEqual(['A1', 'B1', 'A2']);
  });

  it('multi 丢掉标题近重复的结果', async () => {
    const runner = new FreeSearchRunner({
      adapters: [
        adapter('anysearch', async () => [
          hit('上海天气预报', 'https://a/1'),
          hit('上海天气预报15天', 'https://a/2'),
        ]),
        adapter('bing-rss', async () => [hit('北京天气预报', 'https://b/1')]),
      ],
      now: () => 1_000,
    });
    const outcome = await runner.run('q', makeCfg(['anysearch', 'bing-rss'], { searchMode: 'multi', maxResults: 3 }));
    expect(outcome.hits.map((entry) => entry.title)).toEqual(['上海天气预报', '北京天气预报']);
  });

  it('同一抓取引擎并发不超过 1', async () => {
    let active = 0;
    let maxActive = 0;
    const runner = new FreeSearchRunner({
      adapters: [
        {
          id: 'baidu-html',
          search: async () => {
            active += 1;
            maxActive = Math.max(maxActive, active);
            await new Promise((resolve) => setTimeout(resolve, 20));
            active -= 1;
            return [hit('B', 'https://b/1')];
          },
        },
      ],
      now: () => 1_000,
    });
    const cfg = makeCfg(['baidu-html']);
    await Promise.all([
      runner.run('q1', cfg, 'baidu-html'),
      runner.run('q2', cfg, 'baidu-html'),
    ]);
    expect(maxActive).toBe(1);
  });

  it('searxng-public 使用公共实例配置，空实例时跳过', async () => {
    let seenInstance = '';
    const runner = new FreeSearchRunner({
      adapters: [{
        id: 'searxng-public',
        search: async (_query, options) => {
          seenInstance = options.instance ?? '';
          return [hit('S', 'https://s/1')];
        },
      }],
      now: () => 1_000,
    });
    const cfg = makeCfg(['searxng-public']);
    const outcome = await runner.run('q', cfg);
    expect(seenInstance).toBe('https://searxng.world');
    expect(outcome.hits).toHaveLength(1);
    const empty = makeCfg(['searxng-public'], { searxngPublicInstance: '' });
    const skip = await runner.run('q2', empty);
    expect(skip.failures[0]?.kind).toBe('config');
  });

  it('proxyUrl 透传给引擎', async () => {
    let seenProxy = '';
    const runner = new FreeSearchRunner({
      adapters: [{
        id: 'ddg-html',
        search: async (_query, options) => {
          seenProxy = options.proxyUrl ?? '';
          return [hit('D', 'https://d/1')];
        },
      }],
      now: () => 1_000,
    });
    await runner.run('q', makeCfg(['ddg-html'], { proxyUrl: 'http://127.0.0.1:7890' }));
    expect(seenProxy).toBe('http://127.0.0.1:7890');
  });

  it('检查点显示平均耗时', async () => {
    const runner = new FreeSearchRunner({
      adapters: [adapter('anysearch', async () => [hit('A', 'https://a/1')])],
      now: () => 1_000,
    });
    const cfg = makeCfg(['anysearch']);
    await runner.run('q', cfg);
    const point = runner.checkpoints(cfg).find((entry) => entry.id === 'anysearch');
    expect(point?.reason).toContain('均');
    expect(runner.ledger.get('anysearch')?.calls).toBe(1);
  });
});
