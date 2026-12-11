# 配置说明

项目根目录创建共享 TypeScript 配置。按[快速开始](./GETTING-STARTED.md)将它传给 `stalux(config)` 和 `defineCollections(config)`。

```ts title="stalux.config.ts"
import { defineStaluxConfig } from "@xingwangzhe/stalux/config";

export default defineStaluxConfig({
    contentDir: "stalux",
    settings: {
        site: { title: "My blog", description: "Notes", url: "https://example.com", timezone: "Asia/Shanghai" },
        author: { name: "Alex", avatar: "/avatar.png", bio: "Writer" },
    },
});
```

## 从 YAML 迁移

以旧 YAML 的 `id` 为 `settings` 的键，其余字段为值。提供 `settings` 时必须填写 `site`、`author`，并一次迁入要保留的全部分组。省略 `settings` 时继续加载旧 YAML。Markdown 内容保持原路径。下文示例是 `settings` 对象内的字段片段。

| 配置分组 | 作用 |
| --- | --- |
| `settings.site` | 站点元信息、主题色、时区、天气 |
| `settings.author` | 作者姓名、头像、简介、公开职业 |
| `settings.navs` | 顶部导航与移动端菜单 |
| `settings.footer` | 页脚徽章、备案、运行时间等 |
| `settings.links` | 友情链接 |
| `settings.comment` | Waline 评论 |
| `settings.head` | 统计脚本与自定义 head |
| `settings["media-links"]` | 社交媒体图标 |
| `settings.promote` | LLM 提示文本、Markdown 导出 |
| `settings["ai-discovery"]` | llms.txt 等 AI 发现文件、WebMCP 启停 |
| `settings.typetexts` | 首页打字机文案 |

## 网页路由尾斜杠

在站点的 `astro.config.ts` 中设置 Astro 的 `trailingSlash`。Stalux 用同一设置生成站内链接、canonical、RSS、sitemap 和 Waline 评论路径。

| 设置 | 规范文章地址 |
| --- | --- |
| `never` | `/posts/example` |
| `always` | `/posts/example/` |
| `ignore` 或省略 | `/posts/example` |

演示站使用 `trailingSlash: "always"` 和 `build.format: "directory"`。例如，`/archives/` 生成 `dist/archives/index.html`，渲染时 `Astro.url.pathname` 为 `/archives/`。以它为基准的相对 URL 也按目录解析。

### Stalux 如何读取配置

- `src/index.ts` 在 Astro 集成初始化时读取站点的 `trailingSlash`，把 `always` 转成构建选项，供 Astro 页面、浏览器脚本和构建后处理使用。
- `src/utils/public-routes.ts` 的 `toRoutePath()` 和 `toPublicUrl()` 按选项生成网页地址。导航、文章链接、canonical、Open Graph、JSON-LD、RSS/Atom、文章索引和 Waline 都使用这套路径规则。
- 构建后处理会统一正文里的站内网页链接，sitemap 序列化也使用相同规则。相同源码可以针对不同站点生成带斜杠或不带斜杠的地址。

改完站点配置后重新构建和部署站点即可。静态托管平台需要能提供对应的 URL，切换已有站点时也要核对 Waline 的历史评论路径。首页和文件端点保留各自的地址。

## 站点：`settings.site`

```ts title="stalux.config.ts · settings"
site: {
    lang: "zh-CN",
    title: "我的博客",
    description: "站点描述",
    url: "https://example.com",
    accentPreset: "violet",
    timezone: "Asia/Shanghai",
    favicon: "/favicon.ico",
    canonical: "https://example.com",
    rss: {
        limit: 20
    }
},
```

| 字段 | 说明 |
| --- | --- |
| `lang` | 站点语言，驱动界面文案与 WebMCP 工具描述（`en` / `zh-CN` 等） |
| `title` / `description` | 站点标题与默认描述，用于 SEO、RSS 和分享卡片 |
| `url` | 站点绝对地址，用于 canonical、feed、sitemap 和分享图 |
| `accentPreset` | 暗色背景的强调色预设；默认 `amber`。同时用于文章和 Waline，代码块语法高亮不随它变化 |
| `timezone` | 站点时区，用于解析无时区 frontmatter 日期和格式化输出 |
| `favicon` | 站点图标路径 |
| `canonical` | 可选 canonical 地址；不填时使用 `url` |
| `weather` | 访客天气组件，见下文 |
| `rss.limit` | RSS 与 Atom 输出的最新文章数量；省略时输出全部文章 |

### 暗色站点该选哪种？

| 值 | 颜色 | 色值（仅作参考） |
| --- | --- | --- |
| `amber`（默认） | 琥珀金 | `#FFD76A` |
| `coral` | 珊瑚红 | `#FFA4A0` |
| `jade` | 翡翠绿 | `#83DFB1` |
| `sky` | 天蓝 | `#87CFFF` |
| `violet` | 淡紫 | `#CDBBFF` |

这不是五种背景主题：页面始终为暗色。预设取彩虹中容易分辨的五个位置，没有收录纯蓝、深靛等在暗底上难读的原色，也没有把相近的黄和橙各做一套。正文链接始终带下划线；强调、引用、行内代码分别保留字重、侧边线和等宽字体。徽标和表头用亮底深字，围栏代码不套正文的强调色。

旧配置不用立刻改。旧字段 `accentColor: "#RRGGBB"` 只作迁移输入，不会原样注入 CSS：按 RGB 色相环的最短距离选预设，近中性色（RGB 最大与最小通道差小于 12）回到琥珀金。新旧字段同时存在时以 `accentPreset` 为准。原金色、淡紫色会保留原值；新配置请直接写上表名称，拼错会在构建时报告。

设计检查分别参考 WCAG 2.2 的[文本对比度](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)、[非文本对比度](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)和[颜色不能是唯一线索](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)。普通字号按 4.5:1，识别控件所需的状态标记按 3:1；不是只比较强调色与纯黑。若自行覆写背景或 CSS，应重新检查实际叠色。

内置背景会按视口选择移动版或桌面版，不需要修改配置。通过 CSS 变量 `--stalux-bg-image` 提供的自定义背景优先，详见[背景资源](./PERFORMANCE.md#背景资源)。

## 作者：`settings.author`

```ts title="stalux.config.ts · settings"
author: {
    name: "xingwangzhe",
    avatar: "/avatar.png",
    bio: "Blog Theme Stalux",
    jobTitle: "Software Engineer"
},
```

`jobTitle` 会写入首页和文章页 JSON-LD 的 `Person` 实体，帮助 Agent 识别作者的公开职业角色；它不改变页面上的作者卡片样式。这是构建期元数据，不会创建联系 API，也不会暴露私密信息，只应填写本来就准备公开的职业称谓。

## 首页打字机：`settings.typetexts`

```ts title="stalux.config.ts · settings"
typetexts: {
    items: [
        "Free for free, not free for charge!",
        "Where's the any key?",
        "Press F12?",
        "Hello World!"
    ]
},
```

第一句随 HTML 完整渲染，先停留再开始动效。默认输入 100ms / 字素、删除 33ms / 字素，完整文字停留 1500ms、清空后等待 500ms。行为细节见 [功能行为](./FEATURES.md#首页打字机)。

## 评论：`settings.comment`

```ts title="stalux.config.ts · settings"
comment: {
    enabled: true,
    waline: {
        serverURL: "https://walines.example.com",
        lang: "zh-CN",
        login: "force",
        recaptchaV3Key: "",
        turnstileKey: "",
        dark: true,
        reaction: false,
        meta: [
            "nick",
            "mail",
            "link"
        ],
        requiredMeta: [],
        commentSorting: "latest",
        wordLimit: 200,
        pageSize: 10
    }
},
```

`enabled: false` 隐藏评论区。原生 Astro 评论组件复用 Waline 服务端和每页的评论路径。进入视口附近时才请求数据，离开页面时取消本页请求。评论正文与表单使用系统字体。

现有配置沿用 `serverURL`、`lang`、`locale`、`meta`、`requiredMeta`、`login`、`commentSorting`、`wordLimit`、`pageSize`、`emoji`、`reaction`、`dark`、`noCopyright`、`noRss`、`recaptchaV3Key` 和 `turnstileKey`。用 `imageUploader: false` 关闭图片插入。表情使用 URL 预设包，默认文案提供简体中文和英语，其他语言可由 `locale` 提供文案。

评论账号通过 Waline 弹窗登录。升级后已有用户需重新登录一次，登录令牌会绑定当前 Waline 服务地址。编辑器提供基础 Markdown 预览，Waline 仍负责已提交评论的服务端渲染。原客户端的运行时 `highlighter`、`texRenderer`、外部 GIF 搜索和自定义上传回调需要单独实现。

## 统计与自定义 head：`settings.head`

```ts title="stalux.config.ts · settings"
head: {
    bingClarityId: "YOUR_CLARITY_PROJECT_ID",
    anyhead: ""
},
```

字段含义、加载时机和 GA 后台设置见 [统计](./ANALYTICS.md)。

## LLM 推广与 Markdown 导出：`settings.promote`

```ts title="stalux.config.ts · settings"
promote: {
    export_md: true
},
```

| 字段 | 说明 |
| --- | --- |
| `llm_promote` | 向 AI 爬虫输出的隐藏版权 / 许可文本，支持 `{author}` `{url}` `{title}` `{cc}`；留空则关闭 |
| `export_md` | 是否输出文章 Markdown 导出端点，并让 sitemap 收录 `/posts/*.md`；WebMCP 的 `stalux_read_post` 也会优先读取它 |

## AI 发现：`settings["ai-discovery"]`

```ts title="stalux.config.ts · settings"
"ai-discovery": {
    conformance: "essential"
},
```

| 取值 | 行为 |
| --- | --- |
| `disabled` | 不生成 AI 发现文件，同时停止注册 WebMCP 工具 |
| `essential`（默认） | 生成 `llms.txt` + `llms-full.txt` |
| `recommended` / `complete` | 当前与 `essential` 相同，保留给未来扩展 |

WebMCP 在 `essential` / `recommended` / `complete` 下启用。详见 [WebMCP](./WEBMCP.md)。

## 天气：`settings.site` 的 `weather`

访客天气默认关闭：

```ts title="stalux.config.ts · settings"
site: {
    weather: {
        enabled: true
    }
},
```

开启后显示在页脚文字区域（含访客 IP 和近似位置）及桌面文章右侧时钟下方。进入可见区域后自动向 IP.SB 查询（失败时回退到 IPinfo）近似城市，再向 Open-Meteo 查询天气，不调用浏览器 GPS。

| 项 | 说明 |
| --- | --- |
| 外部请求 | IP.SB / IPinfo 会收到访客 IP；Open-Meteo 会收到保留两位小数的经纬度 |
| 缓存 | 20 分钟会话缓存只保存城市、访客 IP 与天气，不保存经纬度 |
| 失败 | 接口失败显示重试，并保留上次天气；VPN 可能显示出口城市 |
| 暂停 | 后台、视口外及 Astro 软导航时停止工作 |
| 许可 | Open-Meteo 免费接口仅限非商业使用并受调用额度限制，组件附数据来源及许可链接 |

## 导航、页脚、友链与社交

| 配置分组 | 主要内容 |
| --- | --- |
| `settings.navs` | `items` 列表，每项含 `title`、`link` 和可选的 `icon`；同时用于顶部导航和移动端抽屉 |
在 `settings.navs` 的 `items[].icon` 填入 [Lucide 图标库](https://lucide.dev/icons/)中的图标名，例如 `rocket` 或 `arrow-down-0-1`。图标以 SVG 内联输出到桌面和移动导航。省略该字段时只显示链接文字。名称无效时构建输出警告，链接仍会显示。旧名称 `home`、`wormhole` 分别兼容 `house`、`shell`。
| `settings.footer` | 徽章分组、备案信息、版权与运行时间；折叠分组使用原生懒加载，禁用 JavaScript 时仍可展开 |
| `settings.links` | 友情链接卡片，图标只在接近视口时请求 |
| `settings["media-links"]` | 首页与页脚的社交图标，支持 `simple-icons` 名称 |

页脚徽章在构建期输出为带内容哈希的独立 SVG；自定义组件传入且不在 `settings.footer` 中的徽章保留 Data URL 支持。

友链的 `icon` / `avatar` 设置无需迁移。较大的同站静态头像会自动生成较小的 WebP；远程地址和动画原样保留。参见[响应式图片与外链封面](./PERFORMANCE.md#响应式图片与外链封面)。

## 组件覆盖

组件覆盖不走 YAML，而是在 `astro.config.ts` 里传入路径，见 [组件覆盖](./COMPONENTS.md)。
