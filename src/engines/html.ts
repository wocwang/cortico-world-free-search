/** HTML / XML 文本清洗与结果收集。只处理字符串，不发请求。 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  middot: '·',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  laquo: '«',
  raquo: '»',
  times: '×',
  divide: '÷',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
};

export function decodeEntities(input: string): string {
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, name: string) => {
    const key = name.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ENTITIES, key)) return ENTITIES[key];
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return match;
  });
}

export function stripTags(html: string): string {
  return decodeEntities(
    String(html ?? '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function sliceByCodePoint(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('');
}

export function cleanTitle(raw: string): string {
  return sliceByCodePoint(stripTags(raw).replace(/^[\s\-–—|·•]+|[\s\-–—|·•]+$/g, ''), 240);
}

export function cleanSnippet(raw: string): string {
  const text = stripTags(raw);
  const cut = sliceByCodePoint(text, 300);
  return cut.length < text.length ? `${cut}…` : cut;
}

export interface RawHit {
  title: string;
  url: string;
  snippet: string;
}

export function pushResult(target: RawHit[], seen: Set<string>, title: string, url: string, snippet: string): void {
  const clean = cleanTitle(title);
  const href = decodeEntities(String(url ?? '')).replace(/^\/\//, 'https://');
  if (!clean || clean.length < 2 || !/^https?:\/\//i.test(href)) return;
  if (seen.has(href)) return;
  seen.add(href);
  target.push({ title: clean, url: href, snippet: cleanSnippet(snippet ?? '') });
}

/** 反爬 / 验证码页面特征；命中就按 bot-wall 处理。 */
const BLOCK_MARKERS = [
  /\bcaptcha\b/i,
  /unusual traffic/i,
  /are you a robot/i,
  /verify you are human/i,
  /bots use duckduckgo/i,
  /complete the following challenge/i,
  /select all squares/i,
  /访问异常/,
  /安全验证/,
  /验证码/,
  /人机校/,
  /请开启\s*javascript/i,
  /enable javascript/i,
];

export function looksBlocked(html: string): boolean {
  return BLOCK_MARKERS.some((marker) => marker.test(html));
}

/** DuckDuckGo 的跳转链：/l/?uddg=<encoded>；解不出就返回原值。 */
export function extractDdgUrl(href: string): string {
  const raw = decodeEntities(String(href ?? '')).replace(/^\/\//, 'https://');
  try {
    const url = new URL(raw, 'https://duckduckgo.com');
    const target = url.searchParams.get('uddg');
    if (target) return decodeURIComponent(target);
  } catch {
    return raw;
  }
  return raw;
}

export function absoluteUrl(href: string, origin: string): string {
  const value = decodeEntities(String(href ?? '')).trim();
  if (!value) return '';
  if (value.startsWith('//')) return `https:${value}`;
  if (value.startsWith('/')) return `${origin.replace(/\/+$/, '')}${value}`;
  return value;
}

function queryTokens(query: string): string[] {
  const text = query.toLowerCase();
  const tokens = new Set<string>();
  for (const word of text.match(/[a-z0-9]{2,}/g) ?? []) tokens.add(word);
  for (const run of text.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g) ?? []) {
    if (run.length === 1) tokens.add(run);
    for (let index = 0; index < run.length - 1; index += 1) tokens.add(run.slice(index, index + 2));
  }
  return [...tokens];
}

/**
 * Bing 在无结果或出口 IP 被限时，会返回与查询无关的缓存 SERP。
 * 查询 token 与结果文本完全无重叠时判为无关，交给回退链换下一家。
 */
export function looksRelevant(query: string, hits: ReadonlyArray<{ title: string; snippet: string }>): boolean {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return true;
  const text = hits.map((hit) => `${hit.title} ${hit.snippet}`).join(' ').toLowerCase();
  return tokens.some((token) => text.includes(token));
}
