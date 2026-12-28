# Xeno RepoMap · SDD

先确定要交付的行为，再选择实现和验收方式。业务工程通过 npm 安装 [@xteamoon/xeno](https://www.npmjs.com/package/@xteamoon/xeno)。[T11 迁移记录](part1-repomap/lessons/T11.md)说明运行依赖、类型和源码分析样本的区别。早期课文链接到同级 Xeno 仓库，只有跟读框架源码时才需要另行检出。

## Part 1 · 从仓库到可核对的报告

| 我想知道 | 入口 |
| --- | --- |
| 什么算完成，哪些输入不能读 | [需求与验收](part1-repomap/spec.md) |
| 哪些代码来自参考实现，哪些由 Xeno 接管 | [设计与取舍](part1-repomap/plan.md) |
| 每个阶段做到哪里 | [任务和证据](part1-repomap/tasks.md) |
| 如何分步复现开发 | [施工单](part1-repomap/steps.md) |
| 从前端一路学到 Agent | [学习记录](part1-repomap/learn.md) |
| 在自己的机器重复验证 | [实验与验收](part1-repomap/walkthrough.md) |

## Part 2 · 用 Xeno 的模型读 Xeno

先看[学习记录与实测范围](part2-real-model/learn.md)，再按[人工源码对照](part2-real-model/reference.md)区分装配关系、运行时调用和业务语义。每个阶段的真实执行情况见[验收记录](part2-real-model/tasks.md)。

[需求](part2-real-model/spec.md) · [实验设计](part2-real-model/plan.md) · [施工单](part2-real-model/steps.md) · [复现实验](part2-real-model/walkthrough.md)

顺序为 spec → plan → tasks → implement。需求变化先更新对应合同，再记录实验前提、预期、实际结果、异常和修复。每课保留可运行的命令。在线、离线和模拟结果分别标明。
