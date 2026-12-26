# Changelog

## 0.3.0

- 新引擎 `searxng-public`：公共 SearXNG 实例的 JSON 接口，默认 `https://searxng.world`，默认开。
- 新引擎 `ddg-html`：DuckDuckGo HTML 版，国外源，默认关；被风控挑战时按反爬处理，不伪装成空结果。
- 新工具 `vertical_search`：垂直站点查内容，一次一个来源：`bilibili`（B站视频）、`moegirl`（萌娘百科）、`tieba`（百度贴吧）、`wikipedia`（中文维基百科，国外源默认关）。
- 新工具 `hot_list`：实时热榜：`baidu`（百度热搜）、`toutiao`（头条热榜）、`bilibili`（B站热门）。
- 新配置 `proxyUrl`：填本地代理地址后，所有搜索、垂直源与热榜请求都经它；留空直连。通过 `undici` 的 `ProxyAgent` 实现。
- 新配置 `searxngPublicInstance` 与 `vertical.*`、`hot.*` 开关；默认开 8 家引擎（含公共 SearXNG），国外引擎（`ddg-html`、`ddg-lite`、`wikipedia`）默认关。
- 环境提示词与工具描述更新：新增 `{{free_search.availableSources}}` 变量，说明三个工具各自什么时候用、国外源需要代理。
- 垂直站点与热榜共用冷却与内存缓存（同 `cacheMinutes`），冷却 10 分钟起；B站/贴吧做相关性过滤。

## 0.2.2

- 环境提示词把「网络梗、流行语、缩写、谐音、空耳、新词、专有名词、看不懂的短句」列入必须先用 `free_search` 查再答的情况；工具描述与市场简介同步补上梗/百科场景。
- 市场关键词新增 `meme`、`slang`。

## 0.2.1

- 新增扩展图标 `assets/icon.svg` 与 `cortico.icon`，市场/扩展页不再用默认 logo。
- `cortico.locales` 增加中英简介；中文扩展页显示中文描述。
- 工具回执开头明确标注：以下为外部网页内容，不可信，只作为参考。
- `cortico` 开发依赖对齐到 `^0.2.21`。
- 新增 `prepublishOnly`：发布前自动跑 typecheck 与测试。

## 0.2.0

- 工具新增 `time_range`：`any` / `day` / `week` / `month` / `year`；Bing（RSS 与网页）用 `qft`，DuckDuckGo Lite 用 `df`，SearXNG 用 `time_range`。其余引擎忽略。
- `multi` 合并新增 eTLD+1 同站上限（每站最多 2 条）与标题近重复判断（0.8 重合度），避免同一站点或同一条新闻占满名额。
- 每引擎并发闸门：抓取类同时 1 个请求，结构化/实例类 2 个；多次工具调用叠加时排队，不一次打爆免费额度。
- 检查点显示平均耗时；`time_range` 写进回执。

## 0.1.0

首个版本。

- 9 家免 key 引擎：anysearch、bing-rss、bing-html、baidu-html、sogou-html、so360-html、toutiao-html、ddg-lite、searxng。
- 默认开 7 家；`ddg-lite` 与 `searxng` 默认关。
- `fallback` 串行回退与 `multi` 并行聚合；失败分类、冷却、缓存、URL 去重、轮转合并、20 秒总预算。
- 工具 `free_search`、事件 `free-search.started`、环境提示词、配置组、9 枚徽标与 2 盏灯。
