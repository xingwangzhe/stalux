---
name: verify-stalux
description: 修改 Stalux 字体、构建队列、归档浮层、样式映射或 SEO 时，先核对模型及反例，再检查真实生产输出。
---

# Stalux 证明优先验证

在仓库根目录读 docs/unicode-proof.md。用 Bun 1.4.5、TypeScript 7.1.2 和 PATH 可见的 Z3 4.13.3 执行 `bun run proof` 和 `bun run node:check`。pre-push 在 Biome 和 Astro 检查前执行同一证明。不要跳过钩子。

## 覆盖记录

起始对照提交 fa2dac153247b5fd6fda3e3a9e819833fdf38bc9，首轮重构和模型同步版本 v1.85.1。按 `git diff v1.85.1 -- src scripts/proofs` 核对后续漂移。只有重新核对源码、反例和模型后才能推进同步版本。

| 实现 | 对应的 scripts/proofs 文件 |
| --- | --- |
| src/internal/unicode-range.ts 的 formatUnicodeRange，font-glyphs.ts 的 glyphPolicy | unicode.ts、unicode.smt2、glyph-policy.smt2 |
| src/internal/bounded-tasks.ts 的 forEachBounded | queue.ts、queue.smt2 |
| src/scripts/archive-descriptions.ts 的 getArchiveDescriptionPosition 与 src/styles/rules/archives.ts | layout.ts、layout.smt2 |
| src/internal/style-names.generated.ts、src/utils/accent-color.ts、style-name.ts | styles.ts |
| src/utils/seo-document.ts 的 buildSeoDocument、serializeSeoSchema 与 public-routes.ts | seo.ts |

## 操作

遇到真实反例，保留原性质和输入域，先复现再修实现。不得为通过检查收紧输入假设、放松结论或删掉反例。若翻译本身与源码不符，保留证据并纠正翻译。

1. 先写出变更的性质和假设。对无界状态修改 SMT 归纳式。有限选择直接调用实现并穷尽配置，不复制相同分支作为预言机。先让错误版本暴露违反性质的输入。
2. `sat` 表示存在违反所检性质的赋值。按模型事件还原到真实调用，区分产品错误和抽象不实。脚本明确标记的变异应得到反例。超时、unknown、工具缺失均不能算通过。摘要不匹配仅表明需审核，不能自动更新。
3. 在独立副本删除 SEO 的 taxonomy 排除项，运行 `bun run proof` 应被拦截。复原后须重新通过。涉及算法时分别核对状态转换、调用方前置条件、代码摘要和反例，按需保留序列化边界与集成检查。
4. 依工作区 AGENTS.md 建立生产副本，用 `bun run proof:output 基线目录/dist 候选目录/dist` 比较保持行为的重构。视觉、速度和资源可用性须分别实测，不能从 SMT 结果推导。报告未覆盖的范围。
