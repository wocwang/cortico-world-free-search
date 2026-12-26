import { describe, expect, it } from 'vitest';
import { FREE_SEARCH_DEFAULTS, type FreeSearchConfigSection } from '../src/config.ts';
import { EngineFailure } from '../src/engines/types.ts';
import {
  parseBaiduHot,
  parseBilibiliHot,
  parseBilibiliHtml,
  parseMoegirl,
  parseTiebaJson,
  parseToutiaoHot,
  parseWikipediaJson,
} from '../src/vertical/parse.ts';
import { ContentRunner } from '../src/vertical/sources.ts';

const cfg = (extra: Partial<FreeSearchConfigSection> = {}): FreeSearchConfigSection => ({
  ...FREE_SEARCH_DEFAULTS,
  vertical: { ...FREE_SEARCH_DEFAULTS.vertical },
  hot: { ...FREE_SEARCH_DEFAULTS.hot },
  ...extra,
});

describe('vertical parsers', () => {
  it('parseBilibiliHtml 从卡片里取标题、BV 链接与元信息', () => {
    const html = `
      <div class="bili-video-card__wrap">
        <a href="//www.bilibili.com/video/BV1abc/"><div class="bili-video-card__stats">
          <span class="bili-video-card__stats--item"><svg></svg><span>10.7万</span></span>
          <span class="bili-video-card__stats__duration">02:06:08</span>
        </div></a>
        <div class="bili-video-card__info"><a href="//www.bilibili.com/video/BV1abc/">
          <h3 class="bili-video-card__info--tit" title="哈基米1-3"><em>哈基米</em>1-3</h3>
        </a><span class="bili-video-card__info--date">12月22日</span></div>
      </div>`;
    expect(parseBilibiliHtml(html, 5)).toEqual([{
      title: '哈基米1-3',
      url: 'https://www.bilibili.com/video/BV1abc/',
      snippet: '播放 10.7万 · 时长 02:06:08 · 12月22日',
    }]);
  });

  it('parseMoegirl 读条目页', () => {
    const html = `<h1 id="firstHeading">哈基米</h1><div class="mw-parser-output"><p>哈基米是网络流行语。</p></div>`;
    const hits = parseMoegirl(html, 'https://zh.moegirl.org.cn/index.php?search=x', 5);
    expect(hits[0]?.title).toBe('哈基米');
    expect(hits[0]?.snippet).toContain('网络流行语');
  });

  it('parseMoegirl 读搜索结果页', () => {
    const html = `<div class="mw-search-result-heading"><a href="/index.php?title=A">词条A</a></div>
      <div class="searchresult">摘要A</div>`;
    const hits = parseMoegirl(html, 'https://zh.moegirl.org.cn/index.php?search=x', 5);
    expect(hits[0]).toEqual({ title: '词条A', url: 'https://zh.moegirl.org.cn/index.php?title=A', snippet: '摘要A' });
  });

  it('parseTiebaJson 读 post_list', () => {
    const json = { data: { post_list: [{ tid: '123', title: '柚子社', content: '内容', user: { user_name: 'u' }, forum_name: '柚子社吧' }] } };
    expect(parseTiebaJson(json, 5)).toEqual([{
      title: '柚子社',
      url: 'https://tieba.baidu.com/p/123',
      snippet: '柚子社吧 · u · 内容',
    }]);
  });

  it('parseWikipediaJson 拼词条链接并去标签', () => {
    const json = { query: { search: [{ title: 'YUZUSOFT', snippet: '<span>柚子</span>社' }] } };
    expect(parseWikipediaJson(json, 5)).toEqual([{
      title: 'YUZUSOFT',
      url: 'https://zh.wikipedia.org/wiki/YUZUSOFT',
      snippet: '柚子社',
    }]);
  });

  it('parseBaiduHot 从内嵌 s-data 取热榜', () => {
    const html = `<!--s-data:{"data":{"cards":[{"component":"rankList","content":[{"query":"热搜一","rawUrl":"https://www.baidu.com/s?wd=1","hotScore":"100","desc":"描述一"}]}]}}-->`;
    expect(parseBaiduHot(html, 10)).toEqual([{ title: '热搜一', url: 'https://www.baidu.com/s?wd=1', meta: '热度 100', desc: '描述一' }]);
  });

  it('parseToutiaoHot 读 data 数组', () => {
    expect(parseToutiaoHot({ data: [{ Title: '头条一', Url: 'https://www.toutiao.com/trending/1', HotValue: '55' }] }, 10))
      .toEqual([{ title: '头条一', url: 'https://www.toutiao.com/trending/1', meta: '热度 55', desc: '' }]);
  });

  it('parseBilibiliHot 读 popular 列表', () => {
    const json = { data: { list: [{ title: '热门视频', bvid: 'BV1xx', owner: { name: 'UP主' }, stat: { view: 12345 }, desc: '简介' }] } };
    expect(parseBilibiliHot(json, 10)).toEqual([{
      title: '热门视频',
      url: 'https://www.bilibili.com/video/BV1xx',
      meta: 'UP主 · 播放 12345',
      desc: '简介',
    }]);
  });
});

describe('ContentRunner', () => {
  it('关闭的来源直接失败', async () => {
    const runner = new ContentRunner({ now: () => 1_000 });
    const outcome = await runner.vertical('tieba', 'x', cfg({ vertical: { ...FREE_SEARCH_DEFAULTS.vertical, tieba: false } }), 5);
    expect(outcome.failure?.kind).toBe('config');
    expect(outcome.failure?.message).toMatch(/关闭/);
  });

  it('垂直搜索命中缓存', async () => {
    let calls = 0;
    const runner = new ContentRunner({
      now: () => 1_000,
      verticalFetchers: {
        bilibili: async () => {
          calls += 1;
          return [{ title: 'B', url: 'https://www.bilibili.com/video/BV1', snippet: 'S' }];
        },
      },
    });
    await runner.vertical('bilibili', '哈基米', cfg(), 5);
    const second = await runner.vertical('bilibili', '哈基米', cfg(), 5);
    expect(calls).toBe(1);
    expect(second.fromCache).toBe(true);
    expect(second.hits).toHaveLength(1);
  });

  it('反爬失败进入冷却', async () => {
    let calls = 0;
    let clock = 1_000;
    const runner = new ContentRunner({
      now: () => clock,
      verticalFetchers: {
        moegirl: async () => {
          calls += 1;
          throw new EngineFailure('萌娘百科返回反爬页面', 'bot-wall');
        },
      },
    });
    const first = await runner.vertical('moegirl', 'x', cfg(), 5);
    expect(first.failure?.kind).toBe('bot-wall');
    const second = await runner.vertical('moegirl', 'y', cfg(), 5);
    expect(calls).toBe(1);
    expect(second.failure?.message).toMatch(/冷却中/);
    clock += 11 * 60 * 1000;
    const third = await runner.vertical('moegirl', 'z', cfg(), 5);
    expect(calls).toBe(2);
    expect(third.failure?.kind).toBe('bot-wall');
  });

  it('热榜命中缓存', async () => {
    let calls = 0;
    const runner = new ContentRunner({
      now: () => 1_000,
      hotFetchers: {
        baidu: async () => {
          calls += 1;
          return [{ title: '热搜', url: 'https://x', meta: '热度 1', desc: '' }];
        },
      },
    });
    await runner.hot('baidu', cfg(), 10);
    const second = await runner.hot('baidu', cfg(), 10);
    expect(calls).toBe(1);
    expect(second.fromCache).toBe(true);
  });
});
