import { describe, expect, it } from 'vitest';
import { parseAnysearch } from '../src/engines/anysearch.ts';
import { parseBingRss } from '../src/engines/bing-rss.ts';
import { parseBingHtml } from '../src/engines/bing-html.ts';
import { parseBaiduHtml } from '../src/engines/baidu-html.ts';
import { parseSogouHtml } from '../src/engines/sogou-html.ts';
import { parseSo360Html } from '../src/engines/so360-html.ts';
import { parseToutiaoHtml } from '../src/engines/toutiao-html.ts';
import { parseDdgLite } from '../src/engines/ddg-lite.ts';
import { parseDdgHtml } from '../src/engines/ddg-html.ts';
import { parseSearxng } from '../src/engines/searxng.ts';
import { looksRelevant } from '../src/engines/html.ts';
import { bingAgeFilter, ddgDf, searxTimeRange } from '../src/engines/time.ts';
import { similarTitle, siteKey } from '../src/engines/url.ts';

describe('engine parsers', () => {
  it('anysearch 读 data.results，丢没有 url 的条目', () => {
    const hits = parseAnysearch({
      code: 0,
      data: {
        results: [
          { title: 'Any A', url: 'https://example.com/a', snippet: 'SA' },
          { title: 'B', snippet: 'no url' },
        ],
      },
    }, 5);
    expect(hits).toEqual([{ title: 'Any A', url: 'https://example.com/a', snippet: 'SA' }]);
  });

  it('anysearch 业务码非 0 抛失败', () => {
    expect(() => parseAnysearch({ code: 429, message: 'limit' }, 5)).toThrow(/429/);
  });

  it('bing-rss 读 item 的 title/link/description', () => {
    const xml = `<rss><channel><item>
      <title>RSS Title</title><link>https://example.com/rss</link>
      <description><![CDATA[<b>RSS</b> snippet]]></description>
    </item></channel></rss>`;
    expect(parseBingRss(xml, 5)).toEqual([
      { title: 'RSS Title', url: 'https://example.com/rss', snippet: 'RSS snippet' },
    ]);
  });

  it('bing-html 读 b_algo 块的 h2/p', () => {
    const html = `<li class="b_algo"><h2><a href="https://example.com/bing">Bing Title</a></h2><p>Bing snippet</p></li>`;
    expect(parseBingHtml(html, 5)).toEqual([
      { title: 'Bing Title', url: 'https://example.com/bing', snippet: 'Bing snippet' },
    ]);
  });

  it('baidu-html 优先用 mu 属性做真实链接', () => {
    const html = `<div class="result c-container" mu="https://example.com/baidu">
      <h3 class="t"><a href="https://www.baidu.com/link?url=x">Baidu Title</a></h3>
      <div class="content-right">Baidu snippet</div></div>`;
    expect(parseBaiduHtml(html, 5)).toEqual([
      { title: 'Baidu Title', url: 'https://example.com/baidu', snippet: 'Baidu snippet' },
    ]);
  });

  it('sogou-html 把相对 /link 补成绝对地址', () => {
    const html = `<div class="vrwrap"><h3><a href="/link?url=abc">Sogou Title</a></h3>
      <div class="text-layout">Sogou snippet</div></div>`;
    expect(parseSogouHtml(html, 5)).toEqual([
      { title: 'Sogou Title', url: 'https://www.sogou.com/link?url=abc', snippet: 'Sogou snippet' },
    ]);
  });

  it('so360-html 读 res-list 与 res-desc', () => {
    const html = `<li class="res-list"><h3><a href="https://example.com/360">360 Title</a></h3>
      <p class="res-desc">360 snippet</p></li>`;
    expect(parseSo360Html(html, 5)).toEqual([
      { title: '360 Title', url: 'https://example.com/360', snippet: '360 snippet' },
    ]);
  });

  it('toutiao-html 从内嵌 JSON 取 title 与 group 链接', () => {
    const html = `<script>{"title":"Toutiao Title","item_source_url":"/group/123456/","seo_url":"/group/123456/"}</script>`;
    expect(parseToutiaoHtml(html, 5)).toEqual([
      { title: 'Toutiao Title', url: 'https://www.toutiao.com/group/123456/', snippet: '' },
    ]);
  });

  it('toutiao-html 兼容旧版 article_url', () => {
    const html = `<script>{"title":"Old Title","article_url":"https://toutiao.com/group/654321/"}</script>`;
    expect(parseToutiaoHtml(html, 5)).toEqual([
      { title: 'Old Title', url: 'https://www.toutiao.com/group/654321/', snippet: '' },
    ]);
  });

  it('ddg-lite 解 uddg 跳转并读摘要', () => {
    const html = `<a class='result-link' href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fddg">DDG Title</a>
      <td class='result-snippet'>DDG snippet</td>`;
    expect(parseDdgLite(html, 5)).toEqual([
      { title: 'DDG Title', url: 'https://example.com/ddg', snippet: 'DDG snippet' },
    ]);
  });

  it('ddg-html 解 uddg 跳转并读 result__snippet', () => {
    const html = `<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fddg&amp;rut=x">DDG HTML Title</a>
      <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fddg">DDG HTML snippet</a>`;
    expect(parseDdgHtml(html, 5)).toEqual([
      { title: 'DDG HTML Title', url: 'https://example.com/ddg', snippet: 'DDG HTML snippet' },
    ]);
  });

  it('searxng 读 results 数组', () => {
    const json = { results: [{ title: 'Searx Title', url: 'https://example.com/searx', content: 'Searx snippet' }] };
    expect(parseSearxng(json, 5)).toEqual([
      { title: 'Searx Title', url: 'https://example.com/searx', snippet: 'Searx snippet' },
    ]);
  });

  it('looksRelevant 丢掉与查询完全无重叠的 Bing 缓存页', () => {
    expect(looksRelevant('上海 天气', [{ title: '今天上海天气', snippet: '' }])).toBe(true);
    expect(looksRelevant('上海 天气', [{ title: '迷失许愿井', snippet: '欧美恐怖片' }])).toBe(false);
  });

  it('时间过滤映射到 Bing / DDG / SearXNG', () => {
    expect(bingAgeFilter('day')).toBe('+filterui:age-lt1440');
    expect(bingAgeFilter('week')).toBe('+filterui:age-lt10080');
    expect(bingAgeFilter('any')).toBeUndefined();
    expect(ddgDf('month')).toBe('m');
    expect(ddgDf('any')).toBeUndefined();
    expect(searxTimeRange('year')).toBe('year');
    expect(searxTimeRange('any')).toBeUndefined();
  });

  it('siteKey 取近似的 eTLD+1', () => {
    expect(siteKey('https://news.sina.com.cn/a')).toBe('sina.com.cn');
    expect(siteKey('https://www.bbc.co.uk/x')).toBe('bbc.co.uk');
    expect(siteKey('https://example.com/x')).toBe('example.com');
  });

  it('similarTitle 识别同一条标题的不同写法', () => {
    expect(similarTitle('上海天气预报', '上海天气预报15天')).toBe(true);
    expect(similarTitle('上海天气预报', '北京天气预报')).toBe(false);
  });
});
