# WebMCP / AI 代理

Stalux 内置页面内 WebMCP 工具：支持 WebMCP 的浏览器代理或扩展打开站点后，可以调用以下**只读**工具，数据全部来自构建产物，**无需后端**。

> 这不是供桌面 MCP 客户端直接连接的 HTTP `/mcp` 服务；普通静态托管不能处理 MCP JSON-RPC POST 请求。协议以 [WebMCP 社区组草案](https://webmachinelearning.github.io/webmcp/) 为准。

## 如何发现

- **支持 WebMCP 的浏览器或扩展**：先打开站点的 HTML 页面，再通过浏览器的工具列表发现并调用。工具绑定到文档；当前文章工具在首页明确返回“不是文章页”，在文章页返回该页数据。Chrome 的原生实现使用 `document.modelContext`。
- **只会发 HTTP 请求的客户端**：从 `/llms.txt` 的开发者资源找到 `/openapi.json`、`/api/posts.json` 与 Markdown 链接。这个入口不要求运行 JavaScript，也不冒充浏览器的原生工具发现。
- **开发验证**：在 Chrome 中启用 [WebMCP 测试开关](https://developer.chrome.com/docs/ai/webmcp#local-webmcp)，或使用已启用 WebMCP 的浏览器。若正式站点参加 Chrome [Origin Trial](https://developer.chrome.com/docs/web-platform/origin-trials)，可在现有自定义头部（`settings.head.anyhead`）放入 Chrome 为该 HTTPS origin 签发的公开令牌。令牌按域名申请与更新，不随主题发布。

## 工具列表

| 工具 | 功能 | 数据来源 |
| --- | --- | --- |
| `stalux_list_posts` | 分页列出全部文章（含元信息） | `/api/posts.json` |
| `stalux_get_post` | 按 abbrlink / 标题关键词取单篇元信息 | `/api/posts.json` |
| `stalux_current_post` | 当前正在浏览的文章元信息 | `/api/posts.json` |
| `stalux_random_post` | 随机挑一篇文章的元信息 | `/api/posts.json` |
| `stalux_search_posts` | 搜索文章 | `/api/posts.json`，不足时加载 `/orama/documents-v1.bin` 或 `/orama/index.bin` |
| `stalux_read_post` | 分段读取 Markdown；未导出时读取已索引纯文本 | Markdown / Orama |
| `stalux_site_info` | 站点信息 + `llms.txt` / `llms-full.txt` 入口 | `settings.site`（构建期） |

工具声明输入及输出 JSON Schema，并标记 `readOnlyHint: true`。它们不会写入站点数据或主动导航。注册时不下载搜索索引，只有调用相关工具时才读取数据。

## 搜索工具

`stalux_search_posts` 合并已发布元信息中的标题、标签、分类和摘要匹配，以及 [Orama](https://docs.orama.com/docs/orama-js) 的正文命中，直接读取 `hit.document` 中的标题和正文，并从正文截取纯文本摘要。结果附带 `abbrlink` 和完整 URL。

| 行为 | 说明 |
| --- | --- |
| 返回数量 | 每次最多 10 篇并去重 |
| 排序 | 标题匹配优先 |
| 元信息匹配已达 limit | 直接返回，跳过全文检索；`source: "metadata"`、`fullText: false`，`notice` 说明已达上限 |
| 全文索引不可用 | 元信息匹配标记 `source: "metadata"`、`fullText: false` |
| 无匹配且索引不可用 | 返回索引不可用错误，不把故障误报成全文无匹配 |
| 高亮 HTML | 不作为工具摘要返回 |
| 失败加载 | 元信息和 Orama 索引的网络请求可重试 |

## 读取工具

`stalux_read_post` 接受 `id`、`offset`（默认 0）和 `maxChars`（默认及上限 50000）。

| 项 | 说明 |
| --- | --- |
| 偏移单位 | UTF-16 单元，不拆开 emoji 等代理对 |
| 开启 `promote.export_md` | 返回 `format: "text/markdown"` 和 `markdown` |
| 未开启 / Markdown 不可用 | 使用 Orama 的 `post` 精确过滤读取，返回 `format: "text/plain"` 和 `content`，不承诺保留 Markdown 语法或未索引内容 |
| 续读 | 返回 `totalChars`、`truncated`、`nextOffset`；`nextOffset` 非空时再次传入该偏移，直到为 `null` |
| 都关闭 | 返回 `CONTENT_UNAVAILABLE` |

## 生命周期

首访在文档解析后注册，软导航在 `astro:page-load` 注册当前页工具，在 `astro:before-swap` 注销并停止旧注册批次。只发送读取静态资源的请求；不提交搜索词给外部搜索服务、不调用模型、不新增遥测。

文章 `post` 过滤值来自 Orama 索引，Markdown 导出开关来自页面配置。`/api/*.json`、Markdown 和 OpenAPI 均为静态文件，不宣称动态配额或固定 `RateLimit-*` 余量。

## 开启 / 关闭

跟随 `settings["ai-discovery"]` 的 `conformance` 设置：

```ts title="stalux.config.ts · settings"
"ai-discovery": {
    conformance: "essential"
},
```

`disabled` 停止注册工具；`essential`、`recommended` 和 `complete` 均会启用。

设置 `orama: false` 关闭全文索引，工具仍能查元数据并读取已导出的 Markdown。全文查询降级时返回 `fullText: false`。

## 浏览器支持

WebMCP 是社区组草案，原生支持取决于浏览器和版本。可用 `bun run verify:webmcp http://127.0.0.1:4321`，用启用了 WebMCP 的 Chrome 检查生产预览里的真实工具发现与调用。在无原生 `modelContext` 的浏览器上，Stalux 会自动加载官方 [`@w3c/webmcp-polyfill`](https://www.npmjs.com/package/@w3c/webmcp-polyfill) 兜底。兼容层适用于支持该兼容协议的工具端，不会替无原生支持的浏览器打开原生发现。工具类型采用 [`webmcp-types`](https://www.npmjs.com/package/webmcp-types) 的官方字典定义，七个工具全部通过 `document.modelContext.registerTool()` 程序式注册，不依赖任何声明式工具扩展。

## 相关文件

| 配置分组 | 作用 |
| --- | --- |
| `settings["ai-discovery"]` | 启停 AI 发现文件与 WebMCP |
| `settings.promote` | Markdown 导出与 LLM 提示文本 |
| `/llms.txt`、`/llms-full.txt` | 站点 AI 发现入口 |
| `/api/posts.json` | 文章元信息索引 |
| `/openapi.json` | 静态接口描述 |

### 引用文章

从 `/llms.txt` 找到文章后，优先引用 HTML 原文。开启 Markdown 导出时，文章的 YAML 头部包含 `canonical`，与文末原文链接一致。站点配置了 `site.canonical` 时以它为准，未配置时使用站点 URL。HTML 的 JSON-LD 通过 `mainEntity` 和 `mainEntityOfPage` 将网页与文章关联。关闭 Markdown 导出时仍可通过文章索引找到 HTML。

`/llms-full.txt` 是独立的全文入口。需要限制公开范围时，请同时检查 AI 发现配置和 Markdown 导出设置。站点地图只用于发现网页，移除地图中的链接无法阻止公开文件被访问。
