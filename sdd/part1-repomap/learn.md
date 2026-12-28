# Part 1 · 从一个 HTTP 请求读懂 Xeno RepoMap

[需求](spec.md) · [设计](plan.md) · [任务与实验记录](tasks.md) · [施工单](steps.md) · [验收手册](walkthrough.md)

## 第一遍先做一个 10 分钟的实验

要回答的问题是「请求订单列表会走到哪一行？」先看[订单项目](../../fixtures/xeno-shop)，别急着看实现。读完 [router/orders.ts](../../fixtures/xeno-shop/app/router/orders.ts) 再预测三件事。

1. TypeScript 的 `import type` 会留下什么线索？线上一定会执行对应的模块吗？
2. 如果把 `orders.list.bind(orders)` 换成 `orders[key]`，路由、文件依赖和服务定位，哪一个会消失？
3. 如果模型引了正确文件中的错误行，还能把推断画到图上吗？

完成[环境准备](../../README.md)后，在 xeno-repomap 根目录运行。

```sh
npm run lab
```

[lab.ts](lab.ts) 只改临时副本。它启动本机 Xeno 与一个只会回复订单样例的模型测试端点，做四次独立分析。退出时关闭端口并清理临时文件。想在浏览器中核对结果，可以先 `npm run build` 再 `npm run lab -- --html`，打开命令最后打印的 HTML。

| 实验 | 变化 | 可以复查的结果 |
| --- | --- | --- |
| 1 | 加一个 .env 和一个二进制文件 | 6 个文本文件能读，另一个只登记，.env 被排除，模型请求数为 0 |
| 2 | 比较文件依赖和应用入口 | 2 对文件依赖，3 条路由。GET /api/orders 有三个能定位的定义 |
| 3 | 把明确的方法引用改成动态下标 | 仍有 2 对依赖。路由注册行保留，具体 Controller 和 Service 留空。旧快照仍保留 list |
| 4 | 恢复文件、开启模拟模型，先提交错误行再更正 | 6 条推断进入报告，其中 1 条经过修正。另 1 条保持拒绝，原因是 QUOTE_MISMATCH |
| 5 | 查看翻译请求 | 翻译工具只处理已接受的说明和标签。断言检查路由文件名、订单源码和被拒文本均未发送给翻译 Agent |
| 6 | 再跑一次静态分析 | id 变化，内容摘要、静态结论和引用相同 |

**答案**。`import type` 描述类型关系，文件图记录它。运行时可能已擦除它。动态方法会让入口追踪停止，已有的文件引用不受影响。错误的引文必须先被纠正，才有机会进入图中。正确引文仍需要人判断解释是否合理。

## 第二遍逐课跟读

### L0 · 规格怎样约束代码

先读 [R1–R10](spec.md)，挑一句可以让程序反驳的话。以「旧证据保持不变」为例，不能只观察新旧报告的标题。需要保留旧编号，改掉原仓库文件，再用旧编号请求原来的行。这个断言就在 [lab.ts](lab.ts) 第三个实验中。

业务工程和框架各有独立职责。Xeno 负责启动 Koa、装载路由、管理 Agent 和 Trace。这里的 TypeScript 业务代码负责读取仓库、解析、核对与呈现。现在从 npm 安装框架，按 [T11](lessons/T11.md) 可以确认真正加载的入口。另有同级源码时，可以跟读 [Xeno 入口](../../../xeno/index.cjs) 和 [Xeno 的 SDD 顺序](../../../xeno/sdd/README.md)。各阶段的取舍与结果放在[任务板](tasks.md)。

### L1 · 一份不会随工作树漂移的证据

**先猜**。原仓库里某个文件被重写后，为什么旧报告还能打开旧版第 5 行？

按 [输入分类](../../app/repo/source.ts) → [建立快照](../../app/repo/snapshot.ts) → [按清单读取](../../app/repo/snapshot-reader.ts) → [引用检查](../../app/evidence/validator.ts) 的顺序跟读。工作树（working tree）包含未提交的改动，commit 只能标识最近一次提交。快照（snapshot）保存本次读取的文本副本。内容摘要（digest）还会随文件内容变化。

观察每个文件的相对路径、kind、size、sha256。读取时只接受清单里的文本文件。更改工作区不会影响快照。更改已保存的快照，内容检查会失败。超限与二进制文件的内容没有被复制，摘要只使用它们的元数据。

- [T1 的迁移问题](lessons/T1.md) 记录首次失败及六种语言的固定输入。
- [T7b 的损坏实验](lessons/T7b.md) 解释为什么损坏一份报告不能让所有任务都停下。

### L2 · 一条 import 和一次调用

下表同时打开四个位置，对照每一步能确认的事实。

| 位置 | 能看见的内容 | 能确认的事实 |
| --- | --- | --- |
| [orders.ts](../../fixtures/xeno-shop/app/router/orders.ts) 第 5 行 | GET 和绑定方法 | 路由注册指向 orders.list |
| [order-list.ts](../../fixtures/xeno-shop/app/controller/order-list.ts) 第 6 行 | list 方法定义 | Xeno 将 order-list 装载为 orderList |
| 同一文件第 7 行 | getOrders().list() | 方法引用订单服务 |
| [orders.ts](../../fixtures/xeno-shop/app/service/orders.ts) 第 2 行 | list 的实现 | 能定位服务方法定义 |

[JS 解析器](../../app/analyzers/deps/js/extract.ts) 从抽象语法树（AST）提取模块引用。[路径解析](../../app/analyzers/deps/js/resolve.ts) 尝试把它们定位到快照内的文件。然后 [Xeno 入口追踪器](../../app/analyzers/xeno-routes.ts) 单独查找工厂函数、局部别名、绑定方法和服务引用。图上的文件对数、原始引用次数、HTTP 路由数量回答的是三个不同问题。

**动手**。在 [路由测试](../../test/routes.test.ts) 里找同名方法和参数遮蔽（shadowing）用例。先用手指追到最近一次绑定，再看断言。缺少稳定目标时保留入口，不能凭相同的方法名连线。再读 [T2](lessons/T2.md) 与 [T7a](lessons/T7a.md)，比较「项目声明的版本」和「源码直接引用某包」分别能说明什么。

### L3 · 从点击开始分析到重新打开报告

```mermaid
sequenceDiagram
    participant V as Vue 工作台
    participant K as Xeno Koa
    participant J as Jobs
    participant F as 本机文件
    V->>K: POST /api/repomap/jobs
    K->>J: 校验输入并排队
    J->>F: 保存 meta.json
    K-->>V: 202 与任务编号
    V->>K: 订阅 events
    J->>F: 保存快照和第一份 report.json
    J-->>K: 递增 revision
    K-->>V: progress
    V->>K: 读取当前报告
    opt 用户启用 AI
        J->>F: 按阶段更新报告
        K-->>V: progress
    end
    K-->>V: done
```

沿 [Home.vue](../../app/pages/Home.vue) → [路由](../../app/router/repomap.ts) → [控制器](../../app/controller/repomap.ts) → [服务](../../app/service/repomap.ts) → [队列](../../app/engine/jobs.ts) 阅读。特别看服务怎样等到 app.ai 就绪，队列何时写入 revision，以及 [App.vue](../../app/pages/App.vue) 如何忽略过期响应。

**预测一个失败场景**。关闭标签页、断开进度流、主动点停止分别会怎样？关闭标签页只取消订阅。流提前结束时 [events.ts](../../app/pages/events.ts) 尝试轮询。主动停止才向后端发送取消请求。已经写好的报告可以保留。见 [T3](lessons/T3.md)。

### L4 · 在真实 Xeno 上观察一次 Agent

从 [业务编排](../../app/inference/xeno-runner.ts) 跳转到 [Xeno 的 LangGraph](../../../xeno/app/ai/lc-lg-runtime/langgraph/agent.graph.ts)。一次循环可以拆成三问。plan 选了什么工具？execute 允许它读哪个任务？observe 把什么结果放回下一轮？

| Agent | 可做的事 | 本次订单实验的模型调用 / 工具调用 |
| --- | --- | --- |
| architect | 读取静态事实、目录和源码，提交组件与关系 | 6 / 5 |
| flow-tracer | 读取同一快照，提交流程和步骤 | 5 / 4 |
| translator | 只提交待译文字 | 2 / 1 |

具体轮次由[模拟端点](../../test/model.ts)驱动。三个 Agent 共用七个不同的技能（Skill）。[会话映射](../../app/inference/session.ts) 绑定任务，模型不能指定另一个快照。[提交检查](../../app/inference/submissions.ts) 处理错误、重试与数量上限。[流程组装](../../app/inference/flows.ts) 不跨过没有依据的中间步骤。

**操作**。在带模拟标识的 HTML 中打开「执行记录」，展开 architect。第一次提交有拒绝，第二次修正了一个 ID。再看拒绝列表，仍有一条 QUOTE_MISMATCH。原文至少需要 8 个非空白字符，单处引用不能超过 40 行。模型回复来自脚本，Xeno 的运行图、技能校验、证据匹配和报告保存都在实际运行。见 [T4](lessons/T4.md)。

### L5 · 从一条边回到行号

打开 [Dependencies.vue](../../app/pages/Dependencies.vue) 找 `openClaim`，看 [state.ts](../../app/pages/state.ts) 怎样用 claimId 找到结论。再读 [Inspector.vue](../../app/pages/Inspector.vue) 的证据索引。一个服务结论通常同时记录调用行和定义行。先选被点击的方法位置，另一处引用仍然可以切换。

[导出器](../../app/engine/export.ts) 将报告当作 JSON 数据嵌入。浏览器按照文本显示代码，脚本结束标签不能改变页面结构。离线时保留的是[合并后的引文片段](../../app/evidence/snippets.ts)，默认上下各带 2 行，单行最多保留 400 个字符。见 [T5](lessons/T5.md)。

### L6 · 把同一个问题交给编辑器

先用 [MCP 客户端实验](../../test/mcp.test.ts) 验证 `repomap_routes`，再用返回的 claimId 调用 `repomap_find_claims`。比较 includeCode 前后的返回结果。MCP（Model Context Protocol）只传递结构化调用，HTTP 工作台继续负责本机目录、任务和报告。见 [连接方法](../../mcp/README.md) 和 [T6](lessons/T6.md)。

## 最后用三句话检查自己

1. 我能用一个具体文件解释，为什么从语法树得到的依赖不等同于某次请求真正执行的步骤。
2. 我能用任务编号找回旧快照，并说明 commit、内容摘要和 revision 分别标记什么。
3. 我能从一条 AI 结论找到原文、运行编号与错误回执，并指出哪些事实仍然需要人工核对。

对照[验收手册](walkthrough.md)逐项重跑。观察结果与预期不同时，先在对应任务的记录里写出输入、预期、实测和定位过程，再修改实现。
