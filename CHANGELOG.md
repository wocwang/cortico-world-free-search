# Changelog

## 0.1.0

首个版本。

- 9 家免 key 引擎：anysearch、bing-rss、bing-html、baidu-html、sogou-html、so360-html、toutiao-html、ddg-lite、searxng。
- 默认开 7 家；`ddg-lite` 与 `searxng` 默认关。
- `fallback` 串行回退与 `multi` 并行聚合；失败分类、冷却、缓存、URL 去重、轮转合并、20 秒总预算。
- 工具 `free_search`、事件 `free-search.started`、环境提示词、配置组、9 枚徽标与 2 盏灯。
