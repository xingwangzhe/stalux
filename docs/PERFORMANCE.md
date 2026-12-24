# 性能与加载

Stalux 的加载策略以“首屏可读”为优先：首屏外内容、第三方资源和装饰性资源都尽量延后，正文与导航保持可用。

## 按可见性加载

| 资源 | 策略 |
| --- | --- |
| 友链图标 | 滚动到附近时请求（400px 预取边距）；失败保留占位圆盘。同站过大的静态图片使用构建生成的小图 |
| 随机文章侧栏 | 接近视口才请求索引 |
| 评论 | 距离视口约半屏（最多 400px）时加载 |
| 标签云 | 桌面端进入视口附近后动态加载；离屏、切到移动布局或页面隐藏时销毁实例 |
| 时钟 / 页脚运行时间 | 仅在可见时更新；日期仅在跨天时重写 |
| 归档 / 分类 / 标签 | 保留完整静态 HTML。窄屏的分类、标签详情页若有至少 24 张卡，中间卡片推迟离屏布局，首 6 张和末 3 张保持正常布局；聚焦与打印不受影响 |
| 文章目录 | 目录进入视口才观察正文标题；隐藏的移动端侧栏不执行滚动同步 |
| Mermaid | 自包含的静态图在构建时保存为按内容命名的 SVG。浏览器按图片原生懒加载，保留图表尺寸和可访问标题。交互和非独立图表仍内联渲染 |
| Google Analytics | 首屏稳定后加载（见 [统计](./ANALYTICS.md)） |

## 首页路由预热

不因访客在首页停留而下载别的页面。Astro ClientRouter 在鼠标悬停、键盘焦点或手指按下实际链接时预取目标；触屏访客打开导航菜单时，可额外低优先级预热第一条目的地。

| 条件 | 行为 |
| --- | --- |
| `saveData` | 不预热 |
| 2G 网络 | 不预热 |
| 减少流量偏好 | 不预热 |
| 隐藏标签页 | 不预热 |
| 桌面没有交互 | 不启动定时预热，保留悬停与焦点预取 |
| 手机纯触摸 | 不在首屏自动加载其他页面；打开菜单后按需预热第一条路由 |
| 点击已预热路由 | 直接复用缓存 |

## 首屏 CSS

主题默认使用 Astro 的 `build.inlineStylesheets: "never"`，共享样式作为带哈希、可缓存的外部 CSS 输出，组件专用样式按页面加载。样式表正常阻塞首次绘制，避免无样式内容闪烁。

消费项目显式设置 `build.inlineStylesheets: "always"` 可恢复内联，但会增加每页 HTML 大小。

打开搜索时才加载 Orama 搜索组件、样式和索引。详见 [搜索](./SEARCH.md)。

一言按卡片使用浏览器的离屏布局跳过。正文仍在 HTML 中，浏览器查找、深链和打印可访问完整内容。

## 响应式图片与外链封面

较大的本地静态正文 WebP 可以生成 768 像素候选图。构建只保留比原图更小的候选，不覆盖作者已有的 `picture`、`srcset` 或 `sizes`，灯箱仍使用原图。靠近正文开头的优先图片使用与 `img` 匹配的响应式预加载，避免同时请求候选图和原图。

若你有权在自己站点提供某张外链封面，可以提前制作 WebP 快照，放在 `public/stalux-cover-mirrors/<sha256>.webp`；键是 `new URL(cover).href` 的 UTF-8 SHA-256 十六进制字符串。构建只读取本地快照，不访问图片站。卡片最终使用按图像内容命名的同源 URL，更新快照会生成新的缓存键；不存在快照时继续使用原链接。正文、社交预览和来源链接不变。

友链卡片显示 80 CSS 像素的头像。同站、可转换且不小于 8 KiB 的静态图会在生产构建中尝试生成 240 × 240 像素以内的 WebP，仅当体积更小时采用。保留原图、远程 URL、动画和矢量图，不从第三方抓图；继续按可见性加载。未安装 Sharp 时自动回退到原图。

## 现代 JavaScript

TypeScript 使用 ESNext，主题默认将 `vite.build.target` 设为 `"esnext"`，保留现代 JavaScript 语法并减少兼容转换；消费方显式指定的 target 优先。

此目标面向现代浏览器，不会自动补齐缺失的 Web API，也不代表普通脚本会使用 GPU。自有源码由 Biome 的 `noVar`、`useConst` 错误规则约束；第三方依赖和构建器生成的代码不在这项源码约束内。

## 背景资源

内置 42 张背景使用预生成的深色 WebP。视口不超过 600 × 950 CSS 像素时，首访和软导航选用高度最多 1720 像素的移动版；其他尺寸保留桌面版原图。背景是装饰资源：软导航以低优先级加载并解码，失败时保留当前背景。通过 `--stalux-bg-image` 设置的自定义背景不参与切换，不会被重采样；遵循浏览器的减少流量偏好。该优化不增加站点配置项，不改变正文字体、图片或配色。SVG 原图继续保留。

修改原图后运行：

```bash
bun run backgrounds:build
```

重新生成实体资源；消费项目构建只复制资源，不重复栅格化。npm 包只发布运行时需要的 42 组桌面和移动深色 WebP。

## 构建缓存

生产构建在已核对的 Astro 7.4.0、7.4.13、7.4.14、7.5.0、7.5.1 上跳过 Markdown 资源转发模块的重复渲染。Astro 仍会编译实际的正文模块。开发服务器和其他 Astro 版本保留原流程。

静态消费站可在 `src/content.config.ts` 调用 `defineCollections({ ...config, deferRender: false })`。Astro 会在内容同步期渲染 Markdown，并将 HTML 保存到内容缓存供后续构建复用。这个选项会增加内容存储体积，适合构建机有充足内存的站点。MDX 沿用 Astro 的独立编译流程。

| 缓存 | 作用 |
| --- | --- |
| `node_modules/.astro/` | 字体子集、页面后处理、分享图、增量构建 |
| `node_modules/.astro/stalux-page-output/` | 页面后处理结果 |
| `node_modules/.astro/stalux-social-cards/` | OG 分享图 |
| `node_modules/.astro/stalux-page-fonts/` | 生产页面字体子集 |
| `node_modules/.astro/stalux-dev-page-fonts/` | 开发服务器按 HTML 请求生成的字体子集 |

保留该目录可以跨构建复用；删除后会自动重建。Astro 的增量缓存 (`node_modules/.astro`) 如果未在 CI 恢复，会全量重建。

### 开发服务器字体

`bun run dev` 启动时不遍历页面。收到 Stalux 页面的 HTML 请求后，才按该页渲染出的文字生成文楷子集，页面和它的页眉、页脚共用这一份子集。未请求的路由不会生成子集；同一批字形复用缓存，正文加字后重新访问会拿到新的字体 URL。浏览器网络面板可筛选 `_stalux-dev-fonts`。生产构建仍使用独立的共享壳层和页面字体流程。

## 样式输出

Stalux 使用 UnoCSS 在主题内预编译样式，消费项目无需安装或配置 UnoCSS。生产构建会在 Astro 编译与资源哈希生成之前压缩私有 class、CSS variables 和 keyframes；公开变量、`data-*` 行为钩子、第三方组件接口和文章自定义名称保持原义。

不要把动画时长当作完整导航耗时或性能提升数据；性能结论应以独立 preview 中的真实测量为准，并注明浏览器、视口、缓存与网络条件。样式维护细节见 [样式维护](./STYLING.md)。

站点配置入口见[配置说明](CONFIGURATION.md)。


## 逐路由 Lighthouse 验收

1. 使用生产构建的 preview。固定浏览器、Lighthouse 版本、主题设置、网络与 CPU 模拟。线上公网站点另测，不能直接拿线上分数与本地分数算提升。
2. 从生产 sitemap 枚举 URL，按路由模板分层：主页、归档、标签和分类的首页与详情、分页、友链、关于、一言，以及普通、长文、有封面、代码、数学和图片较多的文章。有交互的搜索、导航和评论另外手测，不用首访分数代替交互测试。
3. 先每种模板在手机和桌面各跑一轮，再复测大页面和异常点（至少三次，记录中位数及波动）。保留原始 JSON，记录 LCP 元素与其各阶段、TBT 与长任务、CLS、请求字节数以及无障碍失败项。不要把代理路径的服务器响应时间当成现场数据，也不要为提高分数关闭统计、评论或字体。
4. 检查键盘焦点、手机宽度与缩放、链接识别、代码和表格可读性、导航与返回。自动分数 100 不等于没有阅读障碍。基线和候选要在相同条件下比较。

### Archive font loading

On long archives, the first 24 article titles and the page shell remain in the
preloaded WenKai subset. Extra characters used only by older entries go in a
second WOFF2 file when there are at least 128 such characters. Both subsets use
the same typeface and disjoint Unicode ranges. The browser can request the older
glyphs as needed; the theme keeps every title, link, and date in the original HTML.
No configuration change is required.

Matching consecutive Mermaid stylesheets in the same document share one set
of rules. Only the generated root ID selectors change. Each SVG keeps its
original ID, labels, links, resources, geometry, and accessible name. Styles
with different rules or intervening stylesheets are left alone.

Long articles keep the title, metadata, outline, and first twelve rendered
content blocks in the eager WenKai subset. When at least 128 glyphs only
occur later, a separate face covers the remainder. Both faces are the same
typeface and their glyph ranges are disjoint. Short articles keep a single
file. All text remains in the HTML, including captions and code samples.

The home page's latest-post list uses local UI fonts. Adding titles does
not add their glyphs to the downloadable WenKai font. The site description
remains metadata rather than visible home content.

Generated Mermaid diagrams with a single, fluid SVG and a matching pixel cap
reserve their exact viewBox ratio on an HTML box. This lets the browser defer
the entire offscreen SVG subtree without using an estimated height. Diagrams
with custom dimensions keep normal rendering. Printing always expands the box.


The return-to-top link uses the root scroll timeline and a discrete display
threshold on browsers that support scroll-state container queries. It reserves
no space while hidden and does not animate movement, including in reduced-motion
mode. Other browsers retain the IntersectionObserver fallback. The header uses
one scroll-state attribute for both desktop and phone styling.
