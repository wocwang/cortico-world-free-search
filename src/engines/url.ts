/** URL 归一化、eTLD+1 近似与标题近重复判断。 */

const MULTI_LABEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn',
  'com.au', 'net.au', 'org.au',
  'co.jp', 'ne.jp', 'or.jp',
  'co.kr', 'or.kr',
  'com.hk', 'com.tw', 'com.sg', 'com.my',
  'com.br', 'com.mx', 'com.ar', 'com.tr',
  'co.in', 'co.nz', 'co.za', 'com.ua', 'com.pl', 'com.ru', 'co.il',
]);

export function normalizeUrl(raw: string): string {
  try {
    const url = new URL(raw);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase();
    return url.toString().replace(/\/$/, '');
  } catch {
    return raw.trim().toLowerCase();
  }
}

/** 近似的 eTLD+1，用来限制同一站点占用的结果名额。 */
export function siteKey(raw: string): string {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return host;
    const parts = host.split('.');
    if (parts.length <= 2) return host;
    const lastTwo = parts.slice(-2).join('.');
    if (MULTI_LABEL_SUFFIXES.has(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return lastTwo;
  } catch {
    return raw.trim().toLowerCase();
  }
}

function titleTokens(text: string): Set<string> {
  const lower = text.toLowerCase();
  const tokens = new Set<string>();
  for (const word of lower.match(/[a-z0-9]{2,}/g) ?? []) tokens.add(word);
  for (const run of lower.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g) ?? []) {
    if (run.length === 1) tokens.add(run);
    for (let index = 0; index < run.length - 1; index += 1) tokens.add(run.slice(index, index + 2));
  }
  return tokens;
}

/** 标题近重复：以较小集合为分母，重合度达到 0.8 视为同一条。 */
export function similarTitle(left: string, right: string): boolean {
  const a = titleTokens(left);
  const b = titleTokens(right);
  if (a.size === 0 || b.size === 0) return false;
  let overlap = 0;
  for (const token of a) {
    if (b.has(token)) overlap += 1;
  }
  return overlap / Math.min(a.size, b.size) >= 0.8;
}
