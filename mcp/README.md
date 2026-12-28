# 使用 RepoMap MCP

[工作台说明](../README.md) · [MCP 源码](index.ts) · [本机客户端](client.ts) · [实验](../sdd/part1-repomap/lessons/T6.md)

MCP（Model Context Protocol，模型上下文协议）让编辑器或其他客户端调用本机分析工具。这里由独立 Node 进程读写标准输入输出（stdio），通过本机 HTTP 连接同一个工作台。启动方式不需要修改 Xeno，也不需要把 GitHub 或模型凭据放在 MCP 配置里。

## 连接

1. 在 xeno-repomap 根目录执行 `npm start`。打开 [工作台](http://127.0.0.1:8093/) 确认能访问。
2. 在支持 stdio 的工具客户端中填写 Node 的绝对路径和脚本绝对路径。可在本项目根目录运行以下命令获得实际值。

```sh
node -p 'process.execPath'
node -p 'require("node:path").resolve("mcp/index.ts")'
```

下面是采用 mcpServers 格式的配置示例。不同客户端的外层字段可能不同。替换两个绝对路径即可。若工作台端口有改动，同步调整 REPOMAP_URL。

```json
{
  "mcpServers": {
    "xeno-repomap": {
      "command": "/absolute/path/to/node",
      "args": ["--experimental-strip-types", "/absolute/path/to/xeno-repomap/mcp/index.ts"],
      "env": { "REPOMAP_URL": "http://127.0.0.1:8093" }
    }
  }
}
```

地址只接受带端口的 `http://127.0.0.1` 或 `http://localhost`。不要拼入路径、凭据或查询串。直接在终端运行 `npm run -s mcp` 后进程会等待客户端发送协议消息。如需立即看到一次完整交互，可以在项目目录运行 `node --experimental-strip-types --test test/mcp.test.ts`，测试自行启停隔离的服务和客户端。

## 从任务到源码

| 工具 | 示例参数 | 结果 |
| --- | --- | --- |
| `repomap_config_status` | `{}` | 是否能连接、模型目标、允许根目录数与限额 |
| `repomap_analyze` | `{"input":"@demo"}` | 新任务 id 和报告地址。也支持本机绝对路径和 GitHub 根地址。配置状态中 xenoAvailable 为 true 时可用 @xeno 分析本地框架源码 |
| `repomap_status` | `{"id":"<id>"}` | 阶段、状态与可读版本 revision |
| `repomap_history` | `{"query":"shop","limit":5}` | 找回历史任务编号 |
| `repomap_report` | `{"id":"<id>"}` | 主语言、技术与版本、章节和运行摘要 |
| `repomap_deps` | `{"id":"<id>","query":"router/","direction":"from"}` | 从路由目录出发的文件对及 claimId |
| `repomap_routes` | `{"id":"<id>","query":"GET /api/orders"}` | 入口、控制器、服务与各自定义位置 |
| `repomap_find_claims` | `{"id":"<id>","claimId":"<claimId>","includeCode":true}` | 已通过校验的结论和对应行。默认不返回代码原文 |
| `repomap_setup` | `{"id":"<id>"}` | 已声明的命令和证据位置 |
| `repomap_cancel` | `{"id":"<id>"}` | 停止未结束的任务，保留最近保存的报告 |

先用 analyze 返回的 UUID 替换 `<id>`，再用 deps 或 routes 返回的引用编号替换 `<claimId>`。分析状态是 queued、running、done、failed、cancelled 中的一种。revision 大于零时可以读当前报告，推断部分可能尚未完成。列表参数 offset 从 0 开始，下一页使用返回的 nextOffset。每页默认 12 项，上限 40 项。带代码时最多 8 项，每条引用最多 1200 个字符。

**数据边界**。MCP 使用工作台的目录限制。分析默认关闭 AI。只有在用户同意发送相关源码且服务已配置模型时，才在 analyze 中设置 `"ai": true`。工具结果可能被接收它的客户端转交给另一个模型。即使关闭 AI，路径、命令和说明也可能包含内部信息，请只连接可信客户端。工具不会执行返回的命令。
