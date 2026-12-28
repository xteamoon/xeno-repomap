# Part 1 · 复现和验收记录

[学习路线](learn.md) · [任务板](tasks.md) · [规格](spec.md) · [工程说明](../../README.md)

## 先跑一次

工作目录为 xeno-repomap。准备 Git、Node 和 npm 即可。浏览器测试用已安装的框架包制作临时样本。下面的测试与学习实验使用本机临时目录，不读取真实模型密钥或 GitHub 令牌。网络仓库验收单独进行。

```sh
node --version
git --version
npm ci --ignore-scripts
npm run check
npm run test:browser
npm run lab -- --html
```

`npm run check` 包含 `tsc`、`vue-tsc`、Node 测试和 Vite 构建。浏览器测试另需本机 Chrome 或 Chromium，路径可通过 REPOMAP_CHROME 指定。最后一条命令会打印一个有模拟标识的离线文件路径。只看命令行输出时运行 `npm run lab`。

## 实测环境

当前 npm 依赖的独立安装验收见 [T11](lessons/T11.md)。下表保留最初使用同级源码的测试记录。

2026-12-26 UTC 在 macOS 验收。Git 2.49.0。Xeno 基线 `24dda4b4a299f130d6aa922f7c15e8f9ec2df679`，分支 part3-agent。RepoMap 可执行代码截至 `c928c1d`。后续提交补充文档与验收记录。依赖精确版本见 [package-lock.json](../../package-lock.json)。

| 运行环境 | 类型检查 / Vite | 常规测试 | Chrome 测试 | 本机实验 |
| --- | --- | --- | --- | --- |
| Node 24.19.0 / npm 11.17.0，日常工作区 | 通过 | 193 通过 | 7 通过 | 6 通过 |
| Node 22.15.0 / npm 10.9.2，隔离目录 | 通过 | 193 通过 | 7 通过 | 6 通过 |

常规测试与浏览器测试均无失败、跳过或取消。浏览器计数包含 6 个子场景和 1 个总测试。两次运行是同一组测试。Node 22 会提示类型擦除（type stripping）处于实验阶段。

**安装复核**。先把两个工程各自的提交内容导出到新目录，分别用 `npm ci --ignore-scripts --prefer-offline --no-fund --no-audit` 按锁文件安装。初测 Node 24 下 189 项常规测试与 7 项浏览器测试通过。之后新增 4 个测试，核对两份锁文件均逐字节相同，再在隔离目录使用最终业务代码和 Node 22 运行上表中的全部命令。没有替换原 Xeno 的依赖或改变全局 Node 版本。

## 两个真实仓库

### 从命令行到报告

```sh
npm run -s analyze -- ../xeno --json
npm run -s analyze -- https://github.com/fsiaonma/elpis-repomap.git --json
```

第一条使用另行检出的 Xeno 源码作为分析样本，只有 RepoMap 时可改用 `npm run -s analyze -- . --json`。第二条需要网络。GitHub 输入读取默认分支最新提交，若上游变化，先比较 commit 和内容摘要再比较数量。两次静态分析均未启用外部模型，也未执行目标项目代码。CLI 的 JSON 输出包含本机任务路径，分享时请使用工作台的导出功能。

| 指标 | Xeno 工作区 | [elpis-repomap 固定版本](https://github.com/fsiaonma/elpis-repomap/tree/142de0391bfda17ef0f7bddb530691fda84555cf) |
| --- | --- | --- |
| 版本 / 内容摘要前 12 位 | 24dda4b / 368828b93018 | 142de03 / 115aab0f319f |
| 输入状态 | 本机工作树含已有未提交文件 | 公开 GitHub 根地址 |
| 文件总数 / 可读文本 | 282 / 277 | 389 / 377 |
| 目录数 / 文本行数 | 112 / 38594 | 145 / 50443 |
| 源码主要语言 | TypeScript 62.13%，Vue 27.35% | TypeScript 51.66%，Vue 24.33% |
| 内部引用 / 去重文件对 | 427 / 419 | 441 / 431 |
| 外部引用 / 内置引用 / 未解析引用 | 109 / 178 / 8 | 116 / 203 / 25 |
| 静态结论 / 被拒结论 | 483 / 0 | 474 / 0 |
| 可定位的 Xeno / Koa 字面量路由 | 18 | 0 |

对本机 Xeno 的最终 CLI 实测耗时 229 毫秒，单次样本仅供定位问题。初版未补齐技术规则时记录过 480 条结论，后来新增 Apache ECharts、Vue Router 和 Zod。主工程语言分布排除常见测试、演示与文档路径。文件数和总行数包含这些目录里符合快照条件的文件。

参考仓库首次从公共 GitHub 获取到保存耗时约 120.6 秒，包含网络时间。重用已保存的同一快照检查所有文本的摘要，重算时内容摘要和完整依赖图都与初版一致，技术栈结论补齐后从 468 条变为 474 条。参考项目使用 NestJS 等模块，路由栏的 0 只说明当前 Xeno / Koa 规则没有匹配注册语句。技术栈仍然可以从源码和清单定位。

### 手动核对四个位置

1. 运行 `npm start`，进入[工作台](http://127.0.0.1:8093/)。如果服务已启动，直接打开页面。选择已有报告或新建 Xeno 分析。
2. 在「业务流程」里搜索 `/api/project/list`。Router 入口在 [project.ts](../../../xeno/app/router/project.ts) 第 10 行，[Controller](../../../xeno/app/controller/project.ts) 定义第 32 行，调用行第 35 行，[Service](../../../xeno/app/service/project.ts) 定义第 28 行。18 条路由都能找到控制器，有 3 条能继续定位到服务。
3. 在「模块依赖」里看未解析列表。Xeno 中 5 处是业务配置占位引用，3 处属于教学实验对同级 elpis-demo 的引用。分析器不会离开快照去另一个项目查文件。
4. 切到参考仓库「技术栈」。Vue Flow 的版本来自 package.json 第 35 行。Vue、Vue Router 和 Element Plus 能分别定位到 dashboard.vue 第 37–39 行。未在主工程声明的版本保持空白。

### 导出验收

```sh
npm run export -- <分析编号>
```

也可以在网页右上角选择「导出」。HTML 自带脚本、样式、许可、引文片段和报告，JSON 供其他程序读取，打印功能生成六节摘要。完整的文件翻页只在本机服务可用时提供。

手动和自动化验收中，三个离线文件均在断网后打开并经过八个页面，没有 HTTP 请求或控制台异常。两份实仓报告打印各 3 页，订单模拟样例 2 页。Xeno PDF 的六个节名、请求路径与服务行号通过文本提取复核。测试还把 HTML 结束标签放到仓库名和代码片段中，确认它们仍是文本。单独检查本机工作台时，最初直接读取刚点击的选项卡，读到的是概览。改为等待目标页出现后，交替打开两份报告三次，三次都能定位到引用。

## 回归测试如何对应到需求

| 需求 | 反例或验收方法 | 入口 |
| --- | --- | --- |
| R1 输入与快照 | 普通目录、已有 Git 仓库、已跟踪目录被换成链接、同长度文本被替换 | [边界](../../test/boundaries.test.ts)、[快照](../../app/repo/snapshot.test.ts)、[损坏恢复](../../test/recovery.test.ts) |
| R2 多语言与启动 | 六组静态样例比对，注释、辅助版本、无启动脚本 | [静态基准](../../app/analyzers/static.test.ts)、[主工程判定](../../test/stack-source.test.ts)、[队列样例](../../test/jobs.test.ts) |
| R3 Xeno 追踪 | 方法绑定、同名、遮蔽、别名和动态目标 | [入口测试](../../test/routes.test.ts) |
| R4 模型与引用 | 错引后更正、未通过保留原因、调用失败、超时、用户中止 | [Agent 集成](../../test/agent.test.ts)、[流程提交](../../app/inference/submissions.test.ts) |
| R5 工作台 | 宽屏、320 和 390 像素、图和代码、断网、打印、复制与下载 | [浏览器](../../test/browser.ts)、[分享遮盖](../../test/sharing.test.ts) |
| R6 任务状态 | 服务重启、停止排队任务和运行任务、SSE 流结束、损坏记录隔离 | [HTTP](../../test/http.test.ts)、[队列](../../test/jobs.test.ts)、[恢复](../../test/recovery.test.ts) |
| R7 CLI 与 MCP | CLI 生成两份真实报告，官方 SDK 子进程通信，10 个工具与 HTTP 对照 | [CLI](../../scripts/analyze.ts)、[MCP](../../test/mcp.test.ts) |
| R8 SDD 与实验 | 先提交规格，逐课记录，六个实验按断言自动判断 | [任务板](tasks.md)、[实验脚本](lab.ts) |
| R9 许可 | 固定上游版本、保留 MIT 许可，导出也包含声明 | [来源及变更](../../third-party/README.md)、[导出器](../../app/engine/export.ts) |

## 已知范围

- 测试调用本机模拟模型，经过真实 Xeno、LangGraph 和技能执行器。外部模型的推断质量、实际令牌消耗、私有 GitHub 访问权限、真实编辑器的 MCP 配置均未实测。
- 注册输入固定为仓库根地址或允许范围内的本地目录。未覆盖任意 Git 平台、跨仓库跳转、动态路由推演、全历史索引及多进程共写数据目录。
- 依赖地图最多绘制 320 个文件节点和 1300 条连线，目录图显示最多 12 个目录与 26 组跨目录依赖。内部文件对可用列表搜索。外部包和未解析引用各保留前 50 项明细，总次数单独统计。
- 引用校验可确认有对应原文。静态关系、模型推断与真实执行轨迹的含义不同。运行单元测试和浏览器测试只验证 RepoMap 自己的行为。
- 本机回环和同源限制适合单机工作台。快照和 Xeno 原始 Trace 只应保存在可信目录。常见文件名过滤与分享时的遮盖都无法识别全部敏感信息。
