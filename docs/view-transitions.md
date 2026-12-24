# Astro 7 页面过渡与生命周期

Stalux 1.86.0 在共享 head 中安装一次 ClientRouter。浏览器支持原生视图过渡时由 Astro 调用 startViewTransition。否则通过 fallback="swap" 交换文档，主题用 WAAPI 完成退场和入场。

| 阶段 | 行为 |
| --- | --- |
| astro:before-preparation | 中止前一次访问的动画，记录焦点，包装默认 loader 等待字体准备。超过 80 ms 显示进度。 |
| astro:before-swap | 以 viewTransition 作为动作与统计的共享标识。保留运行时样式，快照侧栏内容。 |
| swap | 文章间仅换 article 路由片段，标签或分类详情间仅换 taxonomy 路由片段。缺任一节点时执行默认交换。使用 Astro 的脚本去重、head 和焦点处理。 |
| astro:after-swap | 恢复焦点，切换背景，启动内容动效。历史遍历回到页面顶部（有效词卡锚点除外），历史遍历和减少动态效果跳过入场；同页目录锚点保留平滑滚动。 |
| astro:page-load | 当前 DOM 本身待执行的外链和内联模块屏障全部 settle 后，页面就绪信号至多放行一次。页面模块重新挂载，统计等待原生过渡和内容动画完成。 |

## JavaScript 生命周期对照

| 原 Swup hook/职责 | Astro 原生事件与兼容层 |
| --- | --- |
| visit:start / page:load | before-preparation 包装 Astro loader，保留字体验证、进度、路由意图与过期访问隔离。 |
| content:replace | before-swap 包装 swapFunctions：保留持久壳、仅交换路由片段、同步新侧栏；清理旧文档作用域监听器。 |
| content:scroll | after-swap 在 Astro 更新历史与滚动之后执行主题回顶/词卡定位、焦点恢复和动效。 |
| script execution / page:view | Astro 自身去重和执行脚本；在真实交换后记录待执行脚本身份。旧脚本迟到不能提前放行新页面的 page-load。 |
| page-view analytics | 共享页面就绪门禁保证同次提交只通知一次；原统计独立加载 SDK、排队和冻结 URL 的策略不变。 |

Astro 原生 page-load 没有访问身份，两个慢脚本跨导航时旧事件可能先于新脚本到达。兼容层只跟踪本次 DOM 尚未执行的外链并为内联 module 加一个有序屏障；不同提交的脚本身份不复用。捕获 load/error，全部 settle 后才放行 page-load，重复无障碍播报节点移除。既有 SDK 脚本保持持久，不等待遥测上传。迟到模块按既有 page-runtime 早挂载机制注册。两页引用相同且仍在加载的非 rerun 外链时保留原节点与身份，下一页继续等待它；统计 SDK 标记为已执行且持久化，不参与页面等待。兼容旧的忽略、重播标记与常见 JavaScript MIME，同页搜索弹窗卸载实例及观察器，但保留索引和客户端缓存。

## 动效基线

预设来自 [route-motion-policy.ts](../src/utils/route-motion-policy.ts)，参数来自 [route-motion.ts](../src/scripts/route-motion.ts)。桌面列表进入文章为 170 ms，文章互跳 180 ms，上一篇和下一篇为 150 ms。窄屏时长乘 0.75，位移乘 0.6。超过两屏的内容只淡化，位移交给引导区。原生退场使用视口与单独的短内容或引导区快照。背景在新图解码成功后交叉淡入 300 ms。

## 验证范围

运行 `bun run test:run` 和 `bun run proof`。后者固定审阅过的策略和实现，枚举六步内所有开始、中止、完成序列，另以 Z3 检查任意过期完成事件不能清除当前访问，并用移除身份判断的变体验证反例。导航 proof 另以 256 条事件序列和实际脚本身份检查一次性放行；Z3 利用任意整数脚本身份与集合数组验证非匹配 settle 不改变当前项、有待加载脚本时不可放行、已放行时不可再放行，缺少 pending guard 时有 SAT 反例。

`bun run proof:output 旧产物目录 新产物目录` 对照静态产物。浏览器另用生产 preview 检查首页进入文章、返回滚动位置、文章互跳、分类和标签、背景换图与减少动态效果。逻辑证明不覆盖浏览器合成、第三方脚本自身副作用、所有任意网络时序或逐帧像素；双慢脚本等实际时序另用 production preview 复现。

## 证明优先与测试依赖收敛

本次将纯路由测试迁入无 Vitest 依赖的 Bun/Z3 证明脚本（144 个路由种类组合、依赖图及原生路由唯一性契约）。保留实际 DOM 生命周期、浏览器合成与第三方 SDK 的少量见证，不以重复测试数量当作证明力度。以后按性质拆分：纯函数和有限状态机优先不变量/枚举/反例变体；静态产物优先确定性契约；真实浏览器与无法形式化的第三方接口保留代表性见证。只有在对应性质已由独立证明接管后，才删除其冗余 Vitest 用例。当剩余测试不再使用 Vitest、happy-dom 或 coverage-v8 时，再移除对应开发依赖及 CI 命令，不能先删除依赖再宣称等价。
