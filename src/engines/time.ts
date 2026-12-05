import type { TimeRange } from '../config.ts';

const BING_MINUTES: Partial<Record<TimeRange, number>> = {
  day: 1440,
  week: 10080,
  month: 43200,
  year: 525600,
};

/** Bing 的 qft 时间过滤值；any 返回 undefined。 */
export function bingAgeFilter(range: TimeRange): string | undefined {
  const minutes = BING_MINUTES[range];
  return minutes === undefined ? undefined : `+filterui:age-lt${minutes}`;
}

const DDG_DF: Partial<Record<TimeRange, string>> = {
  day: 'd',
  week: 'w',
  month: 'm',
  year: 'y',
};

export function ddgDf(range: TimeRange): string | undefined {
  return DDG_DF[range];
}

const SEARX_RANGE: Partial<Record<TimeRange, string>> = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
};

export function searxTimeRange(range: TimeRange): string | undefined {
  return SEARX_RANGE[range];
}
