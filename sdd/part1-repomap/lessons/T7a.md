# T7a · 声明和源码引用分别能证明什么

[任务板](../tasks.md) · [复现](../walkthrough.md)

### 起点

对 [elpis-repomap 的固定提交](https://github.com/fsiaonma/elpis-repomap/tree/142de0391bfda17ef0f7bddb530691fda84555cf) 实际执行分析，发现主项目的技术清单漏了 Vue。语言栏明明显示 Vue 占 24.33%。根 package.json 声明 Vue Flow，部分 UI 库由框架环境提供。只按清单匹配时，示例项目的 Vue 会被归到辅助目录。

### 一次可重复的修改

`node --experimental-strip-types --test test/stack-source.test.ts app/analyzers/static.test.ts`。先构造只在 fixtures 声明 Vue 2 的项目，根目录的 .vue 页面直接导入 Vue。原来断言得到 auxiliary，期待 primary。[解析依赖](../../../app/analyzers/deps/index.ts) 时已经知道了文件与行号，可以把非测试源码对外部包的直接引用交给[技术归类](../../../app/analyzers/stack/index.ts)。优先使用自己的声明。缺声明时引用代码，版本留空。补回版本为 3.5.47 的根声明后，结论回到根 package.json。多行 import 保留完整范围，注释不会被当作导入。

### 回到真实仓库

再对同一份快照执行静态分析。内容摘要、389 个文件、431 对依赖都一致。识别出 [dashboard.vue 第 37–39 行](https://github.com/fsiaonma/elpis-repomap/blob/142de0391bfda17ef0f7bddb530691fda84555cf/app/pages/dashboard/dashboard.vue#L37-L39) 的 Vue、Vue Router、Element Plus。配合补充的 Dagre、Force Graph、Vue Flow、Zod 等技术规则，带引用的静态结论从 468 条增至 474 条。所有预期样例仍逐字匹配。未在项目中直接引用的框架内部依赖，需要分析对应框架才能确认。
