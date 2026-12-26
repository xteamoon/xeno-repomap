# Part 1 · 任务与验收记录

[需求](spec.md) · [技术方案](plan.md) · [施工单](steps.md)

| 任务 | 涉及合同 | 完成标志 | 进度 |
| --- | --- | --- | --- |
| T0 规格与边界 | R8 R9 | 在实现前记录框架、许可和验收条件 | 完成 |
| T1 静态核心 | R1 R2 R9 | 移植解析器，限制快照，六种语言和错误样例通过 | [完成](lessons/T1.md) |
| T2 Xeno 入口 | R2 R3 | 真实业务习惯下链接路由、Controller、Service，保留原始行号 | [完成](lessons/T2.md) |
| T3 任务与后端 | R1 R5 R6 | 真实 Xeno 启动，创建、查阅、进度、停止、恢复、CLI 可验证 | 待做 |
| T4 Agent | R4 R6 | 真实 LangGraph 走模拟模型，错引修正、失败、取消、翻译可观察 | 待做 |
| T5 报告工作台 | R3 R5 | Vue 单页、图、代码引用、路由、任务、离线导出和打印可用 | 待做 |
| T6 MCP | R7 | 官方 SDK 客户端通过 stdio 调用本地服务 | 待做 |
| T7 学习与验收 | R1–R9 | 完整回归、实测与限制、浏览器、可复现实验、版本清单 | 待做 |

## T0 环境记录

Xeno 为 Koa 框架，服务启动后提供 app.ai.orchestrator.run。框架的原生 runner 固定 5 轮，LangGraph 版接受 maxIterations。SkillContext 有 userId、agent、runId 和 signal。现有系统 Node 为 22.15，本机另有 fnm 的 24.19。使用后者验收，保留原有全局设置。服务端口选 8093，现有前端 9002 不动。

## T1 · 从快照到证据

类型检查通过，原有静态回归 140 项通过。新增边界测试两项先失败，修复后全套 142 项通过。六组 fixtures 的预期内容未改动。

## T2 · 把 Xeno 路由连回源码

Xeno 工作区识别 18 条路由，18 条关联 Controller，3 条还能关联 Service。加入页面别名后未解析引用从 30 减为 8。类型检查和 145 项测试通过。
