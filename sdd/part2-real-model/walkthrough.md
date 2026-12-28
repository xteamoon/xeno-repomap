# Part 2 · 复现实验

从 xeno-repomap 根目录执行。实测 Node 24.19.0。运行框架来自 npm。这个实验另外需要一个待分析的 Xeno Git 仓库，默认 `../xeno`，可通过 `REPOMAP_XENO_DIR` 指定。只有选择 elpis-demo 的模型配置时才需要同级 elpis-demo。前两节可以完全离线完成。

## 复现静态对照

```sh
node --experimental-strip-types sdd/part2-real-model/baseline.ts
```

脚本只分析指定的 Xeno 仓库当前 HEAD。临时目录会自动清理，已有工作台记录不变。检查输出的 `commit`、`digest` 与[实验记录](learn.md)是否相同。提交不同或遮盖规则变化时，不应直接比较图的数量。

## 项目列表的反例

这个实验调用真实路由注册函数、控制器和服务。用最少的上下文替代 HTTP 传输，跳过中间件。示例假设使用 Xeno 提交 24dda4b 自带的 fixture-shop。

```sh
(
cd "${REPOMAP_XENO_DIR:-../xeno}" || exit
node --experimental-strip-types --input-type=module <<'JS'
import Controller from './app/controller/project.ts'
import Service from './app/service/project.ts'
import register from './app/router/project.ts'
import assert from 'node:assert/strict'
const app = { service: {}, controller: {}, config: {} }
app.service.project = new (Service(app))()
app.controller.project = new (Controller(app))()
const routes = new Map()
register(app, { get: (path, handle) => routes.set(path, handle) })
for (const proj_key of [undefined, 'p1', 'p2', 'missing']) {
  const ctx = { request: { query: { proj_key } } }
  routes.get('/api/project/list')(ctx)
  const keys = ctx.body.data.map(item => item.key).sort()
  assert.equal(ctx.status, 200)
  assert.deepEqual(keys, proj_key === 'missing' ? [] : ['p1', 'p2'])
  console.log(proj_key ?? '(全部)', keys)
}
JS
)
```

要连同 HTTP、图编排和知识库的原有测试一起验收，执行以下命令。测试中的语言模型和向量接口使用本地替身。

```sh
(
cd "${REPOMAP_XENO_DIR:-../xeno}" || exit
IP=127.0.0.1 PORT=0 _ENV=local ./node_modules/.bin/mocha --exit \
  test/controller/project.test.js test/ai/langgraph.test.js \
  test/ai/http.test.js test/ai/ingest.test.js
)
```

## 只检查本地配置

选用 Xeno [说明中的业务项目](../../../xeno/README.md#agent-runtime) 时，读取 `elpis-demo/config/config.default.js` 和已有的 `config.local.js`。使用 Xeno 的 deepMerge 合并 LLM 段，解析默认别名。只在可信的本地业务项目中使用，这两个 JS 配置文件会被加载执行。

```sh
node --experimental-strip-types sdd/part2-real-model/run.ts elpis-demo
```

如用户选定了 RepoMap 的配置，可用下方命令。这个实验要求显式提供 `REPOMAP_MODEL`、`REPOMAP_BASE_URL`、`REPOMAP_API_KEY`。进程变量优先，其次读取本项目忽略的 `.env`。不会自动从其他客户端或仓库选模型。

```sh
node --experimental-strip-types sdd/part2-real-model/run.ts repomap
```

通过本地检查只能确认字段存在且形式受支持，连通性和凭据有效性要等实际请求才能判断。无需把密钥写进命令或学习笔记。

## 发起一次真实请求链

**以下操作会向已选定的模型服务发送仓库相关信息和源码片段，可能产生费用。** 仅在确实要新跑一轮时，在选定来源的配置检查命令末尾追加 `--send`。一次任务会根据工具回执请求模型多次。无需在两种来源各跑一次。

- 运行器复用 Xeno 的真实 Agent、技能、LangGraph、存储与 RepoMap 的任务入口。不会开新的 HTTP 端口，也不会从 elpis-demo 引入业务工具、MCP 服务或数据库。
- 输出中的 `分析编号` 可用于下一节。快照和完整报告保存在 `.xeno-repomap/analyses/<编号>/`，Trace 在 `.xeno-repomap/runtime/trace/`。临时输入目录随后删除。
- 只在本机使用。若设置了 `REPOMAP_DATA_DIR`，请让分析和复核使用同一目录。任务结束后再打开使用同一数据目录的工作台。

## 复核已有结果，不产生模型请求

```sh
id='替换为已有分析编号'
node --experimental-strip-types sdd/part2-real-model/audit.ts "$id"
npm run build
npm run export -- "$id" ".xeno-repomap/exports/xeno-ai-$id.html"
```

只传真实 AI 报告的编号。静态任务和内置演示会被阻止。复核命令只证明文件、引用和图的内部一致性。最终还要按[对照表](reference.md)检查语义，并在浏览器中核对图和引用。导出文件含源码片段，保留在本机。
