# cortico-world-free-search

[![ci](https://github.com/wocwang/cortico-world-free-search/actions/workflows/ci.yml/badge.svg)](https://github.com/wocwang/cortico-world-free-search/actions/workflows/ci.yml)

Cortico World：不填 API key 的多引擎网页搜索，另带垂直站点搜索与实时热榜。世界 id `free-search`，工具 `free_search`、`vertical_search`、`hot_list`。

适合查：时效信息（新闻、价格、政策、版本、赛程、天气）、需要出处的结论，以及网络梗、流行语、缩写、谐音、空耳、新词、专有名词和看不懂的短句。遇到不认识的词，先 `free_search` 再答；想看出处、讲解、视频或百科，用 `vertical_search`；问「现在有什么热点」用 `hot_list`。

## 引擎

默认开 8 家；`ddg-html`、`ddg-lite`（国外源，需要代理或 VPN）与 `searxng`（自建实例）默认关。

| id | 方式 | 默认 |
|---|---|---|
| `anysearch` | 匿名 JSON API | 开 |
| `bing-rss` | Bing 公开 RSS | 开 |
| `searxng-public` | 公共 SearXNG JSON（默认 `https://searxng.world`） | 开 |
| `bing-html` | Bing 网页抓取 | 开 |
| `baidu-html` | 百度网页抓取 | 开 |
| `sogou-html` | 搜狗网页抓取 | 开 |
| `so360-html` | 360 搜索抓取 | 开 |
| `toutiao-html` | 今日头条抓取 | 开 |
| `ddg-html` | DuckDuckGo HTML 抓取 | 关（需代理） |
| `ddg-lite` | DuckDuckGo Lite 抓取 | 关（需代理） |
| `searxng` | 自建实例 JSON | 关（需填实例地址） |

抓取类会随页面改版或被反爬挡住；失败会在回执末尾如实列出，不会伪装成 0 结果。抓取族的反爬冷却按 `scrape-cn` / `scrape-global` 分族，互不拖累。DuckDuckGo 出现 bot 挑战页时记为反爬失败并冷却。

## 垂直站点与热榜

`vertical_search`（一次一个来源，1–10 条）：

| source | 内容 | 默认 |
|---|---|---|
| `bilibili` | B站视频搜索结果 | 开 |
| `moegirl` | 萌娘百科词条与站内搜索 | 开（频控时冷却 10 分钟） |
| `tieba` | 百度贴吧帖子（移动端接口） | 开 |
| `wikipedia` | 中文维基百科 API | 关（需代理） |

`hot_list`（一次一个来源，1–20 条）：`baidu` 百度热搜、`toutiao` 头条热榜、`bilibili` B站热门，默认都开。均复用 `cacheMinutes` 内存缓存与失败冷却；回执同样标注结果是外部不可信内容。

## 行为

- `fallback`（默认）：按 `anysearch → bing-rss → searxng-public → bing-html → baidu-html → sogou-html → so360-html → toutiao-html → ddg-html → ddg-lite → searxng` 串行试，拿到非空结果就停。
- `multi`：并发结构化/实例家与最多 3 家抓取，按引擎轮转取结果、URL 归一化去重、截断到 `max_results`。
- 显式 `engine`：只调那一家，不回退；未知 id / 已关闭 / 冷却中分别明确报错。
- `time_range`：`any` / `day` / `week` / `month` / `year`；Bing（RSS 与网页）、DuckDuckGo Lite、SearXNG 支持，其余引擎忽略。
- 失败分类：额度/鉴权/反爬/瞬时/解析失败各有冷却与重试；瞬时失败同家重试一次。
- 并发：抓取类每引擎同时 1 个请求，结构化/实例类 2 个；多次工具调用叠加时排队。
- 合并：按引擎轮转取结果，URL 归一化去重，同站最多 2 条，标题重合度 0.8 以上视为近重复。
- 缓存：相同查询与时间范围默认 5 分钟内存缓存，LRU 32 条；不写盘、不写 Memory。
- 回执：编号 + `[引擎]` + 标题 + 网址 + 摘要；开头标明结果是外部不可信内容，末尾 `via` 说明实际用的哪家，检查点显示平均耗时。
- 代理：`proxyUrl` 留空直连；填 `http://127.0.0.1:7890` 之类的本地代理后，所有搜索、垂直源与热榜请求都经它（`undici` 的 `ProxyAgent`）。Node 自带 `fetch` 不走系统代理，所以需要显式填写。

## 配置

配置段 `worlds.free-search`：`searchMode`、`maxResults`、11 个引擎开关、`searxngInstance`、`searxngPublicInstance`、`proxyUrl`、`vertical.*`、`hot.*`、`timeoutMs`、`totalBudgetMs`、`cacheMinutes`、`language`、`safeSearch`。全部热改，不需要重启。

## 开发

```bash
corepack pnpm install
pnpm typecheck
pnpm test
```

在 Cortico 检出根：

```bash
pnpm describe:extension <本包目录>
pnpm check:extension <本包目录>
```

## 验证到哪

- 第一级：typecheck 与测试（不联网，fetch fixture）。
- 第二级：自描述与干装载。
- 第三级：装进实例后看扩展页「已加载」、时间线出现 `free-search.started`、让 bot 调 `free_search` / `vertical_search` / `hot_list` 看到结果与 `via`。

## 已知限制

- 抓取类没有官方 API 承诺，改版即可能失效；`baidu-html` 与 `sogou-html` 常返回引擎自己的跳转链，不是最终站点 URL。
- 萌娘百科匿名访问有频率限制，连续多次会 403/429，触发后 10 分钟冷却；需降低调用频率。
- DuckDuckGo HTML / Lite 在多次请求后会出现 bot 挑战页，此时会报反爬失败并冷却，过一阵再试。
- `wikipedia` 与 DuckDuckGo 等国外源需要 `proxyUrl` 或系统级 VPN（Node fetch 不走系统代理，只能填 `proxyUrl`）；默认关闭。
- 公共 SearXNG 实例（`searxng.world`）是第三方服务，可能限流或下线；可在 `searxngPublicInstance` 换实例或关掉。
- 匿名额度有限；高频搜索会被限流或反爬。
