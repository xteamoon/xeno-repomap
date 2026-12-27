# Xeno RepoMap

用自己的 [Xeno 框架](../xeno/README.md) 阅读一个代码仓库。输入本机项目路径或 GitHub 仓库根地址，查看技术栈、目录结构、系统架构、模块依赖、业务流程和启动指南。点开一条结论，可以回到分析时的文件和行号。

这是独立的 TypeScript 业务项目，通过 `file:../xeno` 使用同级框架。默认只在本机做静态分析，不需要模型、数据库和向量服务。

[学习路线](sdd/part1-repomap/learn.md) · [六个可运行实验](sdd/part1-repomap/lab.ts) · [验收与限制](sdd/part1-repomap/walkthrough.md) · [SDD](sdd/README.md) · [上游代码声明](third-party/README.md)

## 第一次启动

准备 Git、Node.js 24 和 npm。实测也可使用 Node.js 22.15。两个目录需并排，框架基线为 `part3-agent` 分支的 `24dda4b`，需含 app.ai 和 LangGraph。

```text
projects/
├── xeno/             Xeno 框架及自己的 node_modules
└── xeno-repomap/     本项目
```

新环境在 projects 目录执行。已经准备好依赖时直接在本项目运行 `npm start` 即可。安装命令会重建相应项目的 node_modules。

```sh
cd xeno
npm ci --ignore-scripts
cd ../xeno-repomap
npm ci --ignore-scripts
npm start
```

打开 [本机工作台](http://127.0.0.1:8093/)，选择「Xeno 框架」或「订单示例」，点「开始分析」。结束后进入「业务流程」，在 Xeno 报告中搜索 `/api/project/list`。点击 Service 看定义，再切换到 Controller 的调用行。命令行按 Ctrl+C 停止本机服务。

## 三种使用方式

| 目标 | 命令或入口 |
| --- | --- |
| 打开工作台 | `npm start` 先构建 Vue 工作台，再启动 Xeno |
| 使用已有构建 | `npm run serve` |
| 静态分析一个本地项目 | `npm run analyze -- ../xeno` |
| 分析公共仓库并生成英文报告 | `npm run analyze -- https://github.com/fsiaonma/elpis-repomap.git --en` |
| 让脚本获取任务编号及报告文件 | `npm run -s analyze -- ./fixtures/xeno-shop --json` |
| 把任务导出为单文件 HTML | 构建后执行 `npm run export -- <分析编号> [输出.html]`。目标文件已存在时不会覆盖 |
| 复现学习实验 | `npm run lab`，加 `-- --html` 可以导出带模拟标识的交互报告 |
| 从工具客户端调用 | [MCP 配置与示例](mcp/README.md) |

CLI（command-line interface，命令行）可单独生成静态报告。网页和 MCP 读取相同的数据目录。使用一个工作台进程管理一个数据目录。开发时分别运行 `npm run dev:web` 和 `npm run dev`，前者监听前端文件并重建，后者监听服务端。前端产物由 Xeno 同源提供。

### 配置与数据流向

用自己的模型分析同级 Xeno 时，参见[自分析实验](sdd/part2-real-model/walkthrough.md)和[学习记录](sdd/part2-real-model/learn.md)。实验先在本机准备脱敏快照，分别提供配置检查、显式推断和离线复核入口。

配置来自启动进程的环境。只有手动打开本次任务的「AI 分析」才会调用模型。若使用本机配置文件，可参考 [.env.example](.env.example)，在本项目创建未纳入版本管理的 `.env`，构建后执行下方命令。常规的 `npm start` 读取当前进程已导出的变量。

```sh
npm run build
node --env-file=.env --experimental-strip-types server.ts
```

| 变量 | 行为 |
| --- | --- |
| `PORT` | 默认 8093，仅绑定 127.0.0.1 |
| `REPOMAP_ROOTS` | 允许分析的本地根目录，默认是上级目录。在 macOS / Linux 用冒号分隔。可以缩小到一个项目 |
| `REPOMAP_DATA_DIR` | 默认 `.xeno-repomap`。相对路径从项目根解析 |
| `REPOMAP_GITHUB_TOKEN` | 可选的 GitHub 读取令牌。仅在克隆时通过 Git 子进程环境传入 |
| `REPOMAP_API_KEY` | 未设置时关闭 AI。开启后相关代码片段、路径与说明可能发往所配置的模型 |
| `REPOMAP_BASE_URL`、`REPOMAP_MODEL` | 建议按自己的服务显式设置。当前默认值见 [config.default.ts](config/config.default.ts)。使用支持工具调用和流式返回的 OpenAI 兼容端点。远端使用 HTTPS，本机回环地址也可使用 HTTP |
| `REPOMAP_AGENT_TIMEOUT_MS` | 每个 Agent 的时间上限，默认 600000 毫秒 |
| `REPOMAP_URL` | 仅 MCP 服务进程使用，默认 `http://127.0.0.1:8093` |
| `REPOMAP_CHROME` | 浏览器测试需要时指定 Chrome 或 Chromium 可执行文件的绝对路径 |

### 如何判断一条结论能不能信

- **静态结论**来自文件清单、依赖声明、语法树或已定位的源码。目录图表示 import 关系。路由视图只连接能确定的直接引用。遇到动态分派（dynamic dispatch）时会停在最后一个能证明的位置。
- **AI 推断**必须能找到快照中的行号和原文。引用存在不能保证解释正确。打开「执行记录」检查调用步骤、未通过的原因和模型状态。停止或模型异常时，已写入的部分仍可查看。
- **启动指南**根据项目声明提取。工具不安装也不运行目标项目。复制命令前请先读完脚本。没有可证明的启动脚本时，可能只有安装、构建或测试步骤。

### 文件、隐私与限制

分析时遵守 Git 忽略规则，Git 已跟踪文件仍会列入候选范围。跳过常见的凭据路径、依赖目录和符号链接。上限为 20000 个文件，单文件 1 MiB，总文本 100 MiB。二进制与超限文件仅登记。GitHub 只接受仓库根地址，浅克隆默认分支，克隆上限为 180 秒。一次运行 2 项，队列最多另等 8 项。

```text
.xeno-repomap/
├── analyses/<id>/meta.json       本机任务状态及输入路径
├── analyses/<id>/report.json     报告、引用和可展示的步骤
├── analyses/<id>/snapshot/       快照清单和文本副本
├── runtime/                      Xeno 的本机运行数据和 Trace
└── exports/                      默认 HTML 导出目录
```

原始快照和 Trace（执行轨迹）可能含有敏感信息。请只在可信的单人本机使用，避免将端口转发至公网。HTML 与网页下载的 JSON 会尽量遮盖常见格式的凭据，源码片段和业务信息仍可能敏感，分享前需检查。离线 HTML 保存引用片段，完整文件需要工作台。打印版是六节摘要，保留有限数量的依赖和路由。

## 开发与验收

```sh
npm run check
npm run test:browser
npm run lab
```

`check` 依次运行 TypeScript 和 Vue 类型检查、常规测试与 Vite 构建。浏览器测试用本机 Chrome 或 Chromium，无需登录。学习实验和集成测试使用临时目录与本机模拟模型。真实外部模型、账号与私有 GitHub 权限的验证范围见[验收记录](sdd/part1-repomap/walkthrough.md)。

后端走 Xeno 的 Koa 装载器，模型走真实 app.ai、LangGraph 和 Skill。工作台使用 Vue 3、Vite、D3 Force、Dagre。部分解析器、证据校验、推断组件和测试移植自 [fsiaonma/elpis-repomap](https://github.com/fsiaonma/elpis-repomap/tree/142de0391bfda17ef0f7bddb530691fda84555cf)，保留[原 MIT 许可](third-party/elpis-repomap.LICENSE)。

## 许可证

本项目的原创部分采用 [MIT + NO CLAUDE 许可（MITNC-1.0）](LICENSE)。本许可不向 Anthropic, PBC 等主体授予权利，具体范围见第 2 条。

来自 elpis-repomap 的代码和测试样例继续适用[原 MIT 许可](third-party/elpis-repomap.LICENSE)，具体范围见[第三方代码声明](third-party/README.md)。
