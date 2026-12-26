import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { exportHtml } from '../../app/engine/export.ts';
import { options } from '../../app/engine/options.ts';
import type { Job, RepoReport } from '../../app/shared/contracts.ts';
import { server } from '../../test/helpers.ts';
import { modelServer } from '../../test/model.ts';

// 学习实验只改临时副本。模型响应来自本机，框架、Skill、报告、HTTP 与日常运行时相同。
const folder = await realpath(await mkdtemp(path.join(os.tmpdir(), 'xeno-repomap-lab-')));
const shop = path.join(folder, 'xeno-shop');
const model = await modelServer();
let api: Awaited<ReturnType<typeof server>> | undefined;
function lesson(i: number, question: string, result: string) {
  console.log('\n' + i + ' · ' + question);
  console.log('    ' + result);
}

try {
  await cp('fixtures/xeno-shop', shop, { recursive: true });
  await writeFile(path.join(shop, '.env'), 'DEMO=only-for-the-filter-check\n');
  await writeFile(path.join(shop, 'logo.bin'), Buffer.from([0,1,2]));
  const http = api = await server(path.join(folder, 'local'), { ...model.config, REPOMAP_ROOTS: shop });
  async function analyze(ai = false) {
    const job = await http.submit({ input: shop, language: 'zh', ai });
    const status = await http.wait(job.id);
    assert.equal(status.status,'done',status.error);
    const report = await http.get<RepoReport>('/jobs/' + job.id + '/report');
    return { status, report };
  }

  console.log('Xeno RepoMap · 本机实验 · 订单项目副本 · 兼容模型由脚本模拟');
  const first = await analyze();
  const { report: r } = first;
  assert.equal(r.snapshot.skipped.sensitive, 1);
  assert.equal(r.snapshot.textFiles,6);
  assert.equal(r.sections.structure.data?.totals.files,7);
  assert.ok(!JSON.stringify(r).includes('only-for-the-filter-check'));
  assert.equal(model.requests.length,0);
  lesson(1,'有哪些文件真的被读入了？','6 个文本文件可读，二进制只登记，.env 被排除。有模型配置时静态任务也发出 0 次模型请求。');

  const edges = r.graphs.find(g => g.kind === 'dependencies')!.edges;
  const get = r.routes.find(route => route.method === 'GET' && route.path === '/api/orders')!;
  assert.equal(edges.length,2);
  assert.deepEqual([get.entry.line,get.controller?.line,get.services[0].line],[5,6,2]);
  const claim = r.claims.find(c => c.id === get.services[0].claimId)!;
  assert.deepEqual(claim.evidence.map(e=>e.startLine),[7,2]);
  lesson(2,'两对 import 能说明运行顺序吗？','不能。另查 GET /api/orders，Router:5 → Controller:6，在第 7 行引用 Service:2。');

  const router = path.join(shop,'app/router/orders.ts');
  const original = await readFile(router,'utf8');
  await writeFile(router, original.replace('orders.list.bind(orders)', 'orders[key]'));
  const changed = await analyze();
  const dynamic = changed.report.routes.find(route => route.entry.name === get.entry.name)!;
  assert.ok(dynamic && !dynamic.controller && !dynamic.services.length);
  assert.equal(changed.report.graphs.find(g => g.kind === 'dependencies')!.edges.length,2);
  assert.notEqual(changed.report.repo.contentDigest,r.repo.contentDigest);
  const saved = await http.get<{lines:string[]}>('/jobs/' + r.id + '/file?path=app/router/orders.ts&start=5');
  assert.match(saved.lines[0],/orders\.list\.bind/);
  lesson(3,'改成 orders[key] 后，地图怎样变？','仍有 2 对文件依赖。GET 注册保留，目标方法和后续服务留空。旧快照仍指向 list。');

  await writeFile(router,original);
  const { report: ai } = await analyze(true);
  assert.equal(ai.repo.contentDigest,r.repo.contentDigest);
  assert.equal(ai.stats.claims.static,r.stats.claims.static);
  assert.equal(ai.sections.architecture.data!.submissions.corrected,1);
  assert.equal(ai.stats.claims.inferred,6);
  assert.equal(ai.rejected.length,1);
  assert.equal(ai.rejected[0].reasons[0].code,'QUOTE_MISMATCH');
  lesson(4,'生成的文字都能变成图上的节点吗？','6 条推断的原文通过核对，包括 1 条错引后修正的结论。另有 1 条 QUOTE_MISMATCH 留在拒绝列表。');

  assert.deepEqual(ai.runs.map(run => run.agent),['architect','flow-tracer','translator']);
  assert.ok(ai.runs.every(run=>run.ended === 'completed' && run.runId));
  const translation = model.requests.filter(body => body.tools.some(t => t.function.name === 'submit-translations'));
  assert.ok(translation.length);
  assert.doesNotMatch(JSON.stringify(translation),/app\/router\/orders.ts|没有依据的结论|ctx.body = getOrders/);
  lesson(5,'翻译 Agent 看到了什么？','只收到待翻译的说明。验证请求未包含订单源码、文件路径或被拒结论。');
  for (const run of ai.runs) console.log('    ' + run.agent + ' · 模型 ' + run.modelCalls + ' 次 · 工具 ' + run.skillCalls + ' 次');

  const repeat = await analyze();
  assert.equal(repeat.report.repo.contentDigest,r.repo.contentDigest);
  assert.deepEqual(repeat.report.claims,r.claims);
  const history = await http.get<Job[]>('/jobs');
  assert.equal(history.length,4);
  lesson(6,'按原样恢复文件，再分析一次会怎样？','任务编号变化，内容摘要与静态结论保持一致。四个独立任务均可查询。');

  if (process.argv.includes('--html')) {
    const out = path.join(options().dir, 'exports', 'xeno-shop-lab-' + ai.id + '.html');
    await mkdir(path.dirname(out),{recursive:true,mode:0o700});
    await writeFile(out, await exportHtml({ ...ai, demonstration: true }), {flag:'wx',mode:0o600});
    console.log('\n可离线打开的模拟报告\n' + out);
  }
  console.log('\n6 项实验通过。模拟结果只验证程序行为。');
} finally {
  try { await api?.close(); }
  finally { model.close(); await rm(folder,{recursive:true,force:true}); }
}
