# Part 2 · 看图之前，先沿源码走一遍

**来源为人工源码对照与本机实验。** 下面的图用于核对模型输出，不计入 AI 生成结果。源码指向同级 Xeno 的 `24dda4b`。先猜一道题。请求 `GET /api/project/list?proj_key=p1`，会只返回 p1 吗？

## 1. 框架怎么启动

```mermaid
flowchart TD
  API["xeno.ts 公开 API"]
  API -->|serverStart| K["XenoCore.start · 创建 Koa"]
  API -->|frontendBuild| V["local 开发服务 / production 构建"]
  K --> L["依次装载中间件定义、路由约束、控制器、服务"]
  L --> C["装载配置"]
  C --> E["装载扩展"]
  E -->|app/extend/ai.ts| AI["createAiRuntime"]
  E --> M["注册全局中间件"]
  M --> R["挂载框架与业务路由"]
  R --> S["监听端口"]
  AI --> A["装配 Agent、技能、工具和会话"]
  AI --> B["创建 LLM 网关及检索器"]
```

- [公开 API](../../../xeno/xeno.ts#L28) 分开提供 `frontendBuild` 与 `serverStart`。只启动后端并不会自动执行 Vite 构建。
- [启动顺序](../../../xeno/xeno-core/index.ts#L43) 把 Controller、Service 放在配置和扩展之前。业务层在创建服务时就读取 `app.ai` 会太早。RepoMap 在 [jobs()](../../app/service/repomap.ts#L9) 首次被调用时才创建任务管理器。
- [扩展加载器](../../../xeno/xeno-core/loader/extend.ts#L20) 按文件名挂载扩展。[AI 扩展](../../../xeno/app/extend/ai.ts#L4) 调用 [createAiRuntime](../../../xeno/app/ai/index.ts#L34)。此时已能构造运行时，异步准备工作还有 `ready` 等待点。
- [全局中间件](../../../xeno/app/middleware.ts#L31) 和 [路由注册](../../../xeno/xeno-core/loader/router.ts#L19) 有装载次序。路由绑好一次后，后续 HTTP 请求才执行目标函数。不能把开机装配的每一格都放进每次请求。

## 2. 真正有区分度的业务例子

```mermaid
sequenceDiagram
  participant U as 请求
  participant R as Router
  participant C as ProjectController
  participant S as ProjectService
  U->>R: GET /api/project/list?proj_key=p1
  R->>C: getList(ctx)
  C->>S: getList({projKey})
  Note over S: 找含 p1 的模型，再枚举该模型下的所有项目
  S-->>C: 两项配置 p1 和 p2
  C-->>U: 提取五个字段，success 返回列表
```

这个例子里的“模型”是项目配置模型，和负责生成文本的大语言模型无关。

| 要核对的点 | 直接证据 | 容易误读的地方 |
| --- | --- | --- |
| 入口 | [路由第 10 行](../../../xeno/app/router/project.ts#L10) | 单个项目用的是另一个 URL |
| 取参和调用 | [控制器第 32–43 行](../../../xeno/app/controller/project.ts#L32) | 接收 `proj_key`，传入 `projKey`，最后映射字段 |
| 列表来源 | [服务第 8 行](../../../xeno/app/service/project.ts#L8) 和 [目录装载](../../../xeno/model/index.ts#L79) | 模型目录在服务工厂执行时读入。这里没有每次按请求查数据库 |
| 筛选单位 | [服务第 28–43 行](../../../xeno/app/service/project.ts#L28) | 外层筛选模型，内层遍历项目。p1 和 p2 同属 fixture-shop |
| 断言 | [接口测试第 157–172 行](../../../xeno/test/controller/project.test.js#L157) | 断言按 modelKey 过滤后的数量，未把返回长度固定为 1 |

**本机实测**用同一个注册处理函数传四组参数。不传、传 p1、传 p2 均得到 `[p1, p2]`，传 missing 得到 `[]`。这是一个能推翻错误图解的反例。如果图只写了“查项目列表”，结论大致成立，但仍不足以预测这个响应。具体命令见[复现实验](walkthrough.md#项目列表的反例)。

## 3. 同样是发消息，Agent 和普通聊天走不同路径

```mermaid
flowchart TD
  R["app/router/ai.ts"] --> A["agent/run 或 agent/run/stream"]
  R --> C["chat 或 chat/stream"]
  C --> D["授权后使用 LlmGateway.chat / stream"]
  D --> P["配置选择的 Provider"]
  A --> H["授权、检查 Agent、获取断开信号"]
  H --> Q["orchestrator.run · 根会话按线程排队"]
  Q --> T["启动 Trace、检查输入、读取会话"]
  T --> L["plan · LangChainPlanner"]
  L -->|有工具请求| X["execute · 调用获准的技能或工具"]
  X --> O["observe · 记录结果"]
  O --> L
  L -->|无工具请求或到达上限| F["结束迭代、有检查点时保存会话"]
  F --> Z["结束 Trace，返回结果"]
```

这张图只展开成功主线。流式请求在执行过程中就可发送事件。

1. [路由第 10–11、20–21 行](../../../xeno/app/router/ai.ts#L10) 指向 [run](../../../xeno/app/controller/ai.ts#L50) 或 [chat](../../../xeno/app/controller/ai.ts#L147)。两者都检查身份。普通聊天直接调 [LLM 网关](../../../xeno/app/ai/llm/llm.gateway.ts#L12)，不经过工具循环。
2. [运行时第 55–58 行](../../../xeno/app/ai/index.ts#L55) 同时暴露 nativeOrchestrator 和 orchestrator。默认 Agent 入口使用后者，最终调度 LangGraph。仅看到原生循环的源文件，无法据此断言它负责默认请求。
3. [线程调度](../../../xeno/app/ai/memory/thread.service.ts#L50) 对根会话排队，委派另有分支。[会话生命周期](../../../xeno/app/ai/runtime/run-session.ts#L62) 在迭代前读取记忆，结束时有条件保存，最后在 finally 结束 Trace。
4. [图定义](../../../xeno/app/ai/lc-lg-runtime/langgraph/agent.graph.ts#L69) 明确写出条件边和回边。没有工具请求就能结束。一次 plan 可发起多项工具调用，不能把请求次数和工具次数视为相同。
5. [流式响应](../../../xeno/app/controller/ai.ts#L65) 将 step 和 delta 发给客户端，成功后再发 done。把所有事件放在执行结束后会误导正在调试等待时间的人。

## 4. 入库和查询的方向相反

| 入口 | 发生的事 | 用来识别的源码 |
| --- | --- | --- |
| 管理员导入语料 | 解析目录 → 切片 → 批量向量化 → 校验向量数 → 替换索引 | [权限与入口](../../../xeno/app/controller/ai.ts#L95) · [写入](../../../xeno/app/ai/rag/retriever.ts#L37) |
| 调用检索工具 | 将查询向量化 → 查询 Top-K → 整理命中结果 | [注册条件](../../../xeno/app/ai/index.ts#L40) · [工具入口](../../../xeno/app/ai/tool/builtin/retrieve.tool.ts#L10) · [读取](../../../xeno/app/ai/rag/retriever.ts#L58) |

代码里有检索器，不等于每次聊天都会查询知识库。注册 retrieve 工具还需要 embedding 配置。本轮 RepoMap 分析 Agent 获得的是仓库读取和提交技能，未配置向量检索。

## 核对时怎样记分

启动、项目列表、Agent、普通聊天、入库、检索分别观察。流程可只选主路径。未选择的路径记为未覆盖。逐箭头看下一步能否从上一步到达，再检查文字有没有超出证据。这个对照表不传给模型，也不用于修改原始报告。
