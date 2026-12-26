# 第三方代码声明

本项目使用 [fsiaonma/elpis-repomap](https://github.com/fsiaonma/elpis-repomap/tree/142de0391bfda17ef0f7bddb530691fda84555cf) 的部分 TypeScript 源码与测试样例，按原 [MIT 许可](elpis-repomap.LICENSE) 保留作者和许可声明。参考版本为 `142de0391bfda17ef0f7bddb530691fda84555cf`，引入前将文件与该版本的 Git 树核对。

| 范围 | 本项目的处理 |
| --- | --- |
| app/repo、app/analyzers、app/evidence 与同目录原有测试 | 移植为 Node ESM，调整类型导入、路径、构造器和执行边界。扩展 Xeno 识别、数据过滤、停止和文件读取保护 |
| fixtures 下的 go-app、java-app、js-app、monorepo、no-code、python-app 及 expected | 保留上游六组输入及预期数据，作为只读测试资料，不安装、不运行样例代码 |
| app/inference、app/agents、app/skills、app/prompts 中的对应文件 | 移植推断数据结构、引用提交、工具声明、提示与测试。针对 Xeno 的会话关联、技能上下文、执行接口和取消处理做调整 |

Koa 服务、任务管理、路由追踪、交互界面、报告导出、命令行、MCP 接入和本项目的学习实验在本工程实现。依赖包及各自许可由 npm 随安装提供。
