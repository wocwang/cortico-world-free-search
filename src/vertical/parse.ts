import type { EngineHit } from '../engines/types.ts';
import { absoluteUrl, cleanSnippet, decodeEntities, pushResult, stripTags } from '../engines/html.ts';

export interface HotItem {
  title: string;
  url: string;
  meta: string;
  desc: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function scalar(value: unknown): string {
  return value === undefined || value === null ? '' : String(value).trim();
}

/** B站搜索结果页 HTML：标题在 h3 的 title 属性里，链接在同一张卡片的 <a href>。 */
export function parseBilibiliHtml(html: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const re = /<h3[^>]*class="bili-video-card__info--tit"[^>]*title="([^"]*)"[^>]*>[\s\S]*?<\/h3>/gi;
  for (const match of html.matchAll(re)) {
    if (hits.length >= maxResults) break;
    const index = match.index ?? 0;
    const before = html.slice(Math.max(0, index - 2000), index);
    const hrefs = [...before.matchAll(/href="((?:https?:)?\/\/www\.bilibili\.com\/video\/BV[^"]+)"/g)];
    const href = hrefs.length > 0 ? hrefs[hrefs.length - 1][1] : '';
    if (!href) continue;
    const cardStart = before.lastIndexOf('bili-video-card__wrap');
    const head = cardStart >= 0 ? before.slice(cardStart) : before;
    const after = html.slice(index, index + 1500);
    const date = (/bili-video-card__info--date"[^>]*>([^<]+)</.exec(after)?.[1] ?? '').trim().replace(/^[·\s]+/, '');
    const duration = /bili-video-card__stats__duration"[^>]*>([^<]+)</.exec(head)?.[1]?.trim()
      ?? /bili-video-card__stats__duration"[^>]*>([^<]+)</.exec(after)?.[1]?.trim() ?? '';
    const play = /bili-video-card__stats--item"[^>]*>[\s\S]{0,300}?<span[^>]*>([^<]+)<\/span>/.exec(head)?.[1]?.trim()
      ?? /bili-video-card__stats--item"[^>]*>[\s\S]{0,300}?<span[^>]*>([^<]+)<\/span>/.exec(after)?.[1]?.trim() ?? '';
    const meta = [play ? `播放 ${play}` : '', duration ? `时长 ${duration}` : '', date].filter(Boolean).join(' · ');
    pushResult(hits, seen, decodeEntities(match[1] ?? ''), href.split('?')[0], meta);
  }
  return hits;
}

/** 萌娘百科：命中词条会直接进条目页（h1 + 正文），否则是搜索结果页。 */
export function parseMoegirl(html: string, pageUrl: string, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const headingRe = /<div class="mw-search-result-heading"[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const blocks = [...html.matchAll(headingRe)];
  if (blocks.length > 0) {
    const snippets = [...html.matchAll(/<div class="searchresult"[^>]*>([\s\S]*?)<\/div>/gi)];
    for (let index = 0; index < blocks.length && hits.length < maxResults; index += 1) {
      const href = absoluteUrl(blocks[index][1] ?? '', 'https://zh.moegirl.org.cn');
      pushResult(hits, seen, blocks[index][2] ?? '', href, snippets[index]?.[1] ?? '');
    }
    return hits;
  }
  const h1 = /<h1[^>]*id="firstHeading"[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const contentStart = html.indexOf('mw-parser-output');
  const title = h1 ? stripTags(h1[1]) : '';
  if (title && title !== '搜索结果' && contentStart >= 0) {
    const body = stripTags(html.slice(contentStart, contentStart + 4000));
    pushResult(hits, seen, title, pageUrl, body);
  }
  return hits;
}

/** 贴吧移动端搜索接口：data.post_list。 */
export function parseTiebaJson(json: unknown, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const list = isObject(json) && isObject(json.data) && Array.isArray(json.data.post_list)
    ? json.data.post_list
    : [];
  for (const raw of list) {
    if (!isObject(raw)) continue;
    const tid = scalar(raw.tid);
    if (!tid) continue;
    const content = asString(raw.content);
    const title = asString(raw.title) || cleanSnippet(content);
    const user = isObject(raw.user) ? asString(raw.user.user_name) : '';
    const forum = asString(raw.forum_name);
    const snippet = [forum, user, content].filter(Boolean).join(' · ');
    pushResult(hits, seen, title, `https://tieba.baidu.com/p/${tid}`, snippet);
    if (hits.length >= maxResults) break;
  }
  return hits;
}

/** 中文维基 API：query.search。 */
export function parseWikipediaJson(json: unknown, maxResults: number): EngineHit[] {
  const hits: EngineHit[] = [];
  const seen = new Set<string>();
  const list = isObject(json) && isObject(json.query) && Array.isArray(json.query.search)
    ? json.query.search
    : [];
  for (const raw of list) {
    if (!isObject(raw)) continue;
    const title = asString(raw.title);
    if (!title) continue;
    const url = `https://zh.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    pushResult(hits, seen, title, url, asString(raw.snippet).replace(/<\/?span[^>]*>/gi, ''));
    if (hits.length >= maxResults) break;
  }
  return hits;
}

/** 百度热搜：页面里 <!--s-data:{...}--> 内嵌 JSON。 */
export function parseBaiduHot(html: string, maxResults: number): HotItem[] {
  const match = /<!--s-data:([\s\S]*?)-->/.exec(html);
  if (!match) return [];
  let data: unknown;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }
  const cards = isObject(data) && isObject(data.data) && Array.isArray(data.data.cards) ? data.data.cards : [];
  const card = cards.find((entry) => isObject(entry) && entry.component === 'rankList') ?? cards[0];
  const content = isObject(card) && Array.isArray(card.content) ? card.content : [];
  const items: HotItem[] = [];
  for (const raw of content) {
    if (!isObject(raw)) continue;
    const title = asString(raw.query) || asString(raw.word);
    if (!title) continue;
    const url = asString(raw.rawUrl) || asString(raw.url) || asString(raw.appUrl);
    const score = scalar(raw.hotScore);
    items.push({
      title,
      url,
      meta: score ? `热度 ${score}` : '',
      desc: asString(raw.desc),
    });
    if (items.length >= maxResults) break;
  }
  return items;
}

/** 头条热榜：data[] 里的 Title / Url / HotValue。 */
export function parseToutiaoHot(json: unknown, maxResults: number): HotItem[] {
  const list = isObject(json) && Array.isArray(json.data) ? json.data : [];
  const items: HotItem[] = [];
  for (const raw of list) {
    if (!isObject(raw)) continue;
    const title = asString(raw.Title) || asString(raw.QueryWord);
    if (!title) continue;
    const hot = scalar(raw.HotValue);
    items.push({ title, url: asString(raw.Url).split('?')[0], meta: hot ? `热度 ${hot}` : '', desc: asString(raw.Label) });
    if (items.length >= maxResults) break;
  }
  return items;
}

/** B站热门：data.list 里的 title / bvid / owner.name / stat.view。 */
export function parseBilibiliHot(json: unknown, maxResults: number): HotItem[] {
  const list = isObject(json) && isObject(json.data) && Array.isArray(json.data.list) ? json.data.list : [];
  const items: HotItem[] = [];
  for (const raw of list) {
    if (!isObject(raw)) continue;
    const title = asString(raw.title);
    const bvid = asString(raw.bvid);
    if (!title || !bvid) continue;
    const owner = isObject(raw.owner) ? asString(raw.owner.name) : '';
    const view = isObject(raw.stat) ? scalar(raw.stat.view) : '';
    const meta = [owner, view ? `播放 ${view}` : ''].filter(Boolean).join(' · ');
    items.push({
      title,
      url: `https://www.bilibili.com/video/${bvid}`,
      meta,
      desc: asString(raw.desc),
    });
    if (items.length >= maxResults) break;
  }
  return items;
}
