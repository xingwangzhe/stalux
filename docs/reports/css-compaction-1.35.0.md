# Stalux 1.35.0 生产 CSS 验收记录

2026-10-04。源码模板和开发模式保留可读名称，生产构建在资源哈希生成前通过 Astro、JavaScript、CSS 语法树同步转换主题私有名称。固定映射随包发布：218 个类名、103 个内部变量、23 个动画名。公开字体变量、旧版公开颜色接口、data 行为属性、第三方组件和文章代码示例保留。构建缓存键包含映射、转换实现和浏览器目标。

## 相同主题页面的体积比较

逐文件压缩后求和，单位 bytes；相同 1.34.0 基线和 1.35.0 内容。gzip 使用 Node 默认参数，Brotli 使用 Node 默认质量 11。此值是可重复的产物比较，不代表部署平台实际传输压缩参数。

| 类型 | 文件数 | 原始：之前 → 之后 | gzip：之前 → 之后 | Brotli：之前 → 之后 |
| --- | ---: | ---: | ---: | ---: |
| CSS | 14 | 194729 → 177421 | 40997 → 38835 | 35291 → 33538 |
| HTML | 44 | 3291109 → 3144248 | 561846 → 545208 | 448266 → 438607 |
| JS | 42 | 1083320 → 1082403 | 321416 → 321166 | 275478 → 275236 |

CSS 总体原始体积下降 8.89%，gzip 下降 5.27%，Brotli 下降 4.97%。CSS 中包含保留名称的第三方样式；名称压缩主要针对主题自有规则。共享 CSS、按路由加载和搜索样式延迟加载保留。

## 验证结果

- `bun run check:fix`、`bun run validate`、`bun pm pack --dry-run` 通过。
- 27 个测试文件、180 项测试通过；语句覆盖率 97.49%，分支覆盖率 90.01%。
- 主题 43 条构建路由、44 HTML 文件、37 个字体文件；Pagefind 收录 43 页。首页 Agent 摘要静态内容和 1px 裁剪隐藏检查通过。
- 实体安装最终 1.35.0 包的独立 myblog 副本保持生产原配置，连续两次构建通过：698 条构建路由、702 HTML 文件、525 字体文件，Pagefind 701 页，sitemap 正常，第二次 1380 项恢复缓存。
- 消费者扫描 756 个 HTML/CSS/JS 产物，私有原名称泄漏和缺失资源均为 0。文章中的资源代码示例不作为实际资源链接处理。
- 桌面 1920px、移动 412px 的首页、文章、归档、分类、标签、友链、短句、404 共 16 组前后关键计算样式/布局比较通过；保留前后截图。字体名称和由 clip 改为 clip-path 的隐藏实现不做字符串相等比较。
- Chrome 154 与本机 Firefox 156 各通过 16 项主题交互检查：移动导航、搜索、软导航、背景、目录高亮、回顶、灯箱首次点击、键盘焦点、减少动画及 Agent 隐藏。消费者以真实配置验证 Waline 加载和颜色继承，不提交评论。

## 标准及运行环境限制

Lightning CSS 目标为 Chrome 154、Firefox 157、Safari 26.6；现代 `rgb()`、逻辑属性、`clip-path` 等依据 [MDN CSS](https://developer.mozilla.org/en-US/docs/Web/CSS)核实。移除自有规则的废弃 `clip`、`word-wrap`、非标准字体平滑及冗余前缀；仍需要的多行截断和第三方兼容规则保留。

实际系统 Chrome 154 已运行，Firefox 可用版本为 156，未运行目标 Firefox 157。WebKit 26.6 下载遇到 CDN 连接重置和停滞，未完成 Safari 实机验证。此处不能声称三个最新稳定浏览器全部验收完成。

## Tailwind 检测边界

公开规则来源：[enthec/webappanalyzer t.json](https://raw.githubusercontent.com/enthec/webappanalyzer/main/src/technologies/t.json)，抓取日期 2026-10-04，文件 SHA-256 `aa96b868b7ad19eccd6c1337a59e14f4ff692a5bcb531a7a1021a3cfef7ab1e4`。实际产物检查覆盖变量、指令、注释、CDN 引用、私有名称和公开 sourcemap。

已使用独立 Wappalyzer 6.10.66 CLI 引擎和本机 Chrome 扫描本地页面，并替换其 Tailwind 规则为上述公开快照：未识别 Tailwind CSS。这是实际 CLI 扫描，不是商业 Wappalyzer 服务或扩展的最新缓存结果；未来规则变化无法保证。本次发布和线上验证状态以发布后的实际记录为准。

## 发布与线上最终确认

- 主题发布代码提交 `4bb758fa7004e2b495f787a9dacd95564e88f1d6`，annotated tag `v1.35.0` 已推送；[发布工作流](https://github.com/xingwangzhe/stalux/actions/runs/37191827282)成功，1.x 守卫、完整 validate、npm provenance 与 GitHub Release 均完成。
- npm 官方版本元数据及正式 tarball 均为 HTTP 200，下载文件 SHA-512 与元数据 integrity 一致。发布受理、元数据可见和 tarball 可见分别确认。
- 正式 myblog 仅更新主题依赖和锁文件，提交 `adc7f07382ab5d1905070a7ff767bfc78ae8676c` 已推送 main。连续两次构建均通过，698 路由、702 HTML、525 字体文件、Pagefind 701 页；二次恢复 1380 项缓存。756 个正式产物扫描私有名称泄漏及缺失资源均为 0。
- Cloudflare Pages 部署检查成功；真实域名 `https://xingwangzhe.fun/` 已返回 1.35.0。基于线上 HTML 和模块实际引用检查 53 项：9 页面、31 JS、11 CSS 和 2 个字体样本，均 HTTP 200，私有名称及 Tailwind 特征检查通过。云端与本地构建哈希可能不同，线上验收使用实际线上引用。
- 独立启动的可见系统 Chrome 154 窗口完成线上 16 项验收，全部通过，`pageerror` 为 0：版本、移动菜单开关、搜索结果、软导航、背景切换、主布局、目录与高亮、回顶、真实 Waline 加载、图片锚点与首次点击灯箱、键盘焦点、减少动画、Agent 视觉隐藏。浏览器窗口及标签页保留。
- Wappalyzer 6.10.66 CLI 引擎结合上述当前公开 Tailwind 规则对实际线上首页扫描，未识别 Tailwind CSS；识别到 Astro、Google Analytics、Partytown、RSS、Open Graph。此结论对应本次引擎、规则和访问时间，不代表商业服务缓存或未来规则。
- 复用的无头测试会话出现过 Partytown 0.14.5 worker 异常；独立可见 Chrome 的完整复测以及旧版 1.34.0、新版 1.35.0 的部署预览均未复现。本次未修改 analytics-runtime.ts，不把会话重建表述为统计代码修复。

共享主样式 gzip 从 6284 bytes 降至 5390 bytes（下降 14.23%），Brotli 从 5537 降至 4763（下降 13.98%）。逐个变更 CSS 文件的压缩体积均下降，无局部增长。

本文记录对应版本的实现与测量条件。当前配置入口见[配置说明](../CONFIGURATION.md)。
