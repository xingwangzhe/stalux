# Stalux 形式化验证

## 字体区间合并

在主题根目录执行 `bun run node:check && bun run proof:unicode`。需要安装项目依赖并让 PATH 能找到 Z3 CLI。本轮使用 Bun 1.4.5、TypeScript 7.1.2 和 Z3 4.13.3。求解器只供开发验证使用，生产构建无须安装。命令核验源码摘要并通过标准输入发送 SMT-LIB，不启动 Vitest。超时、未知结果、缺失求解器或结果不符均会失败。

## 证明对象

`src/internal/unicode-range.ts` 的 `formatUnicodeRange` 接收稠密数组，每项恰含一个码点，按数值严格递增。空输入直接返回空串，由测试覆盖。对非空输入，`scripts/proofs/unicode.smt2` 用无量词线性整数算术检验以下三个归纳义务的否定，预期依次为三个 `unsat`。

| 义务 | 实现及模型对应关系 |
| --- | --- |
| 初始状态 | 首点 p 建立活动区间 [p,p]，已输出区间数为零。 |
| 收尾 | 将活动区间追加到已有输出，保持与之前区间的间隔，总区间数在 1 到 n 之间。 |
| 归纳步 | 下一个码点 p 大于末点 e。若 p 与 e 不相邻则输出 [s,e] 并重置 s 为 p。两条分支均更新 e 为 p。 |

任取整数 x，done 表示 x 已在先前输出中。处理 n 个点后，已输出区间数小于 n，活动区间合法，所有已输出点与活动区间起点 s 之间至少隔一个整数。归纳步验证下一状态满足相同约束，且 x 在新区间并集内当且仅当它原先已被覆盖或等于 p。于是每次追加都保持区间有序、互不相交、无法相邻合并，并且最终并集恰好覆盖输入。将模型分支改为永不提前输出，限定从单点出发时必须得到 `sat`。例如输入 0 和 2 会错误覆盖 1。

## 证据边界

这是人工翻译的状态转换。脚本以归一化换行后的 SHA-256 固定已审阅的实现，修改源码后须重新核对模型再更新摘要。该检查只能发现源码变化。Vitest 直接调用 TypeScript 实现，仅检查空输入、码点排序和跨平面 CSS 序列化边界。排序、集合来源、JavaScript 内置操作、字符串编码、CSS 解析和字体渲染均未做形式化证明。

从实现计数，非空输入读取 n 次码点、比较 n−1 次相邻关系。若输出 r 段则追加 r 次，十六进制转换介于 r 和 2r 次。求解器只对段数上界做了归纳检查。排序成本单列，合并阶段在固定码点宽度下为 O(n)，保留 O(r) 段字符串。上述计数无法推导实际耗时或浏览器性能。

## 修改字体代码时如何验证

| 修改目标 | 入口 | 回归检查 |
| --- | --- | --- |
| 隐藏元素、保留字符、首屏与延迟字形分组 | `src/internal/font-glyphs.ts` | `bun run test:run tests/font-slices.test.ts`，尤其是去重后 127 和 128 的分界 |
| 码点排序、CSS 区间合并 | `src/internal/unicode-range.ts` | 先审查模型与摘要并运行证明，再用 `bun run test:run tests/unicode-range.test.ts` 核对编码边界 |
| 文件读写、共享扫描、缓存与原生字体生成 | `src/internal/font-slices.ts` | 检查 `static-output.ts` 的共享扫描和页面输出两处缓存依赖，再比较生产产物中的字体文件及 CSS |

[TypeScript 7 原生编译器](https://devblogs.microsoft.com/typescript/announcing-typescript-7.0/)负责类型检查。证明脚本通过进程标准输入调用 [Z3 整数算术求解器](https://microsoft.github.io/z3guide/docs/theories/Arithmetic/)，无需载入编译器 API。项目的 `node:check` 覆盖脚本，`astro:check` 覆盖主题源码。推送钩子先运行证明，常规生产构建不要求 Z3。

## 仓库证明入口

运行 `bun run proof`。需要 Bun、仓库依赖和 Z3 CLI，本轮使用 4.13.3。Ubuntu 可以安装发行版的 z3 包，或将已解包的可执行文件放进本地 `node_modules/.bin/z3`。后一种方式在清空依赖后需要重新准备。推送时依次执行证明、Biome、Astro 类型检查。证明读工作树，推送前应确保待推提交与受检文件相同。普通构建和线上站点无求解器依赖。

| 范围 | 如何验证 | 适用边界 |
| --- | --- | --- |
| 字形选择 | `glyph-policy.smt2` 检查一次遍历等价于分别判断排除、正文、延迟三个条件。排除优先，正文优先于延迟 | 依赖 parse5 规范化的唯一属性。模型信任隐藏规则和属性到事件的映射 |
| 构建队列 | `queue.smt2` 对领取、完成、捕获错误和退出归纳。忙碌数不超过并发上限，观察到错误后不再领取，成功返回时全部完成 | 单 JS 执行线程、固定普通稠密数组、合法并发度。任务最终结算且回调得到调度时，至多 2n + min(n, limit) 个模型事件。不能推出毫秒数 |
| 归档浮层 | `layout.ts` 从实际样式读取尺寸上限和视口差值。按 `getArchiveDescriptionPosition` 建立实数模型，验证四边至少留 16px，标题右侧间隔至少 12px 或上下间隔至少 8px | 视口宽高均至少 320px，标题完整可见，高度在 0 到视口高度减 128px 之间。假设测量值服从 CSS 限制且可按 max-height 缩小。不含小数舍入、滚动条、部分可见标题和级联 |
| 样式 | `styles.ts` 直接检查生成字典、配色及透明度。原始和压缩标志各运行一次 | 当前预设与生成字典，未覆盖任意背景上的对比度 |
| SEO | `seo.ts` 调用真实生成函数。每个路由类型一个固定路径，六个布尔开关分别穷尽，含两种尾斜杠编译配置 | 固定站点与作者。检查 canonical、OG、robots、Markdown、JSON-LD 等输出，不预言爬虫索引或排名 |

旧算法的反例保留在证明脚本中。例如视口宽高均为 352.5px，标题上沿和下沿都在 345px，浮层高 0.5px，向上放置后下沿在 337px，距离底部仅 15.5px。修复后按实际可见高度夹紧所有方向的纵坐标，底边回到 336.5px。零高度标题仍在证明范围内。

受 [Cassius 的网页布局验证研究](https://github.com/uwplse/Cassius) 启发，这里提取局部几何约束，未使用完整 CSS 引擎。生产页面按 [Google 的 noindex 说明](https://developers.google.com/search/docs/crawling-indexing/block-indexing) 核对禁止索引页面与 sitemap 的关系。参考 [Web Vitals](https://web.dev/articles/vitals) 区分实验室数据和真实用户指标。

## 产物与实测

对相同内容、配置、字体输入的两份生产输出执行 `bun run proof:output 基线目录/dist 候选目录/dist`。检查主题页面 canonical 唯一且与 OG 一致、标签与分类禁止索引、sitemap 不重复且与可索引 canonical 集合相等，比较 canonical 集合、可索引集合、逐页字体声明和 WOFF2。该命令针对保持字体与 URL 行为的重构。有意变更输出时应单独审核差异。无字体和 SEO 标记的静态验证文件跳过。

按工作区指引在独立消费副本测量冷构建、桌面与手机 preview。保留原始样本、缓存状态和异常。数学证明不提供浏览器帧率、交互延迟、搜索排名或完整项目正确性保证。
