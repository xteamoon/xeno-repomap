# Part 1 · 设计与取舍

[需求](spec.md) · [任务](tasks.md) · [施工单](steps.md)

## 基线

- 框架使用 npm 的 [@xteamoon/xeno](https://www.npmjs.com/package/@xteamoon/xeno) 1.0.1。锁定版本及完整性摘要。服务从包入口加载，实验中需要的内部模块使用包内编译结果。仅类型引用在执行前擦除。原本的同级仓库可以作为分析对象，运行 RepoMap 不再需要它。
- 参考 [elpis-repomap 142de03](https://github.com/fsiaonma/elpis-repomap/tree/142de0391bfda17ef0f7bddb530691fda84555cf)。保留 MIT 许可，移植可独立测试的 TS 解析、证据、推断和样例。按清单校验上游文件再移植。Koa 接入、任务存储、Xeno 专项分析、产品界面和客户端由业务工程实现。
- Node 24 原生擦除类型，NodeNext、strict、显式 .ts 导入。浏览器使用 Vue 3 和 TypeScript。Xeno 默认收集 entry.*.js 且现有 9002 已有服务，采用独立的 Vite TS 入口，产物交由 Xeno 的 koa-static 服务。前后端可同源运行，无需第二个端口。

## 数据流

```mermaid
flowchart TD
  Web[Vue] --> K[Xeno Koa]
  MCP[stdio MCP] --> K
  K --> Jobs[任务服务]
  CLI[离线 CLI] --> Jobs
  Jobs --> Snapshot[只读快照]
  Snapshot --> Parse[静态分析与路由追踪]
  Parse --> Store[JSON 报告与状态]
  Parse --> Sessions[一次运行的专属会话]
  Sessions --> Agent[app.ai.orchestrator]
  Agent --> Skills[只读及提交 Skill]
  Skills --> Verify[行号与引文核对]
  Verify --> Store
  Jobs --> SSE[进度事件]
  Store --> Web
  Store --> Export[离线导出]
```

## 关键决策

1. **先保存静态报告**。用同一份快照生成中英文静态文本与图，行号用 1 开始的闭区间。机器确定的事实、模型结论、未解析引用、被拒条目分别存放。依赖图按路径聚合和按文件展开，入口追踪按方法定位。相同输入的静态结果不受模型可用性影响。
2. **沿用 Xeno 真实执行链**。框架没有 Elpis 的 RunOptions.context。利用服务端生成的不可选择身份关联本次分析，在调用范围内注册，finally 释放。Skill 从 Xeno 的 ctx.agent 和 ctx.runId 确认来源。只暴露目录、搜索、按行读取、静态事实和对应的提交动作。Trace 展示必要的步骤，不记环境变量或凭据。
3. **进度独立于任务**。轻量状态与大的 report.json 分离，先写临时文件再重命名。订阅者断开时回收监听。停止按钮通过 AbortSignal 传递到 Git、读取循环、推断。限制并发避免大仓库同时占满内存。
4. **界面围绕证据**。以带行号的代码窗口为交互中心。图、列表、启动命令和路由共用引用组件。没有模型时提供可点击的目录依赖与路由线索，保留来源标识。大图先聚合再展开。报告和本地入口共用渲染代码。避免执行不可信 HTML。
5. **多入口共享逻辑**。HTTP 有明确的本机来源约束与输入校验。CLI 支持无需模型的本机验收。MCP SDK 只走标准输入输出，调用本机工作台接口。模型配置从进程环境获取，避免把 API Key 发给聊天工具。

## 验收策略

每个阶段写下预期和失败条件。组合使用固定样例、缺文件样例、真实 Xeno、回环地址上的模拟 OpenAI 流、MCP 客户端、浏览器和重新启动的服务。静态测试独立于网络。记录使用的 Node 版本、命令、实际数量、资源变化和未执行的外部环节。

## T7 实仓验证补充

1. 使用原始 GitHub 地址实测。Elpis 工作台的根 package.json 声明 Vue Flow 等包，Vue 和 Element Plus 来自框架环境。只按依赖清单分类会漏掉主工程直接使用的技术。复用依赖分析得到的外部模块与行号，缺少主工程声明时才加入导入证据。中英文共用位置，主工程和示例的版本分开。
2. 将 Git 相关子进程串到同一取消信号。快照再次读取时检查清单的大小与摘要。对损坏的中断任务单独降级并保留文件，其他任务继续恢复。仍以本机单服务工作流为范围。
