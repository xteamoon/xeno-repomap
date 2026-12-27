import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { temp, server } from './helpers.ts';
import { modelServer } from './model.ts';
import type { Job, RepoReport } from '../app/shared/contracts.ts';
import { Store } from '../app/engine/store.ts';
import { openSnapshot } from '../app/repo/snapshot-reader.ts';
import { audit } from '../sdd/part2-real-model/audit.ts';

test('模拟兼容流驱动真实 Xeno Agent，先错引、再修正、保留被拒原因、仅翻译已接受文本', { timeout: 35000 }, async t => {
  const dir = await temp(t);
  const model = await modelServer();
  t.after(model.close);
  const api = await server(dir, model.config);
  t.after(api.close);
  assert.equal(api.settings.model?.model, 'local-script');
  const offline = await api.submit({ input: api.settings.demo });
  await api.wait(offline.id);
  assert.equal(model.requests.length, 0, '有密钥也须逐任务开启');
  const job = await api.submit({ input: api.settings.demo, ai: true });
  const result = await api.wait(job.id);
  assert.equal(result.status, 'done', result.error);
  const report = await api.get<RepoReport>('/jobs/' + job.id + '/report');
  assert.equal(report.sections.architecture.status, 'ready', JSON.stringify(report.runs));
  assert.equal(report.sections.architecture.data?.submissions.corrected, 1);
  assert.equal(report.sections.flows.data?.flows[0].steps, 2);
  assert.equal(report.stats.claims.inferred, 6);
  await t.test('离线复核能识别错引、错连和错误的运行归属', async () => {
    const snapshot = await openSnapshot(new Store(dir).snapshot(job.id));
    const count = model.requests.length;
    const result = await audit(report, snapshot);
    assert.equal(result.citations, 6);
    assert.equal(result.unlinkedRuns, 0);
    const wrongQuote = structuredClone(report);
    wrongQuote.claims.find(c => c.source === 'inferred')!.evidence[0].quote = 'a quote that does not exist';
    await assert.rejects(audit(wrongQuote, snapshot), /无法在快照中复验/);
    const wrongEdge = structuredClone(report);
    const arrow = wrongEdge.graphs.find(g => g.kind === 'flow')!.edges[0];
    arrow.from = arrow.to;
    await assert.rejects(audit(wrongEdge, snapshot), /流程箭头/);
    const wrongAgent = structuredClone(report);
    wrongAgent.claims.find(c => c.source === 'inferred')!.runId = report.runs[2].runId;
    await assert.rejects(audit(wrongAgent, snapshot), /运行编号/);
    assert.equal(model.requests.length, count);
  });
  assert.equal(report.stats.rejected, 1);
  assert.equal(report.rejected[0].reasons[0].code, 'QUOTE_MISMATCH');
  assert.ok(report.runs.every(r => r.runId && r.ended === 'completed'));
  assert.deepEqual(report.runs.map(r => r.agent), ['architect', 'flow-tracer', 'translator']);
  assert.equal(report.translations?.en?.untranslated, 0);
  assert.ok(report.claims.filter(c => c.source === 'inferred').every(c =>
    c.runId && report.runs.some(r => r.runId === c.runId) && c.evidence.every(e => e.quote) && report.translations?.en?.claims[c.id]));
  const translator = model.requests.filter(body => body.tools.some(t => t.function.name === 'submit-translations'));
  assert.equal(translator.length, 2);
  assert.ok(translator.every(body => body.tools.length === 1));
  assert.doesNotMatch(JSON.stringify(translator), /ctx.body = getOrders|app\/router\/orders|没有依据的结论/);
  assert.match(JSON.stringify(model.requests), /never in the actual code/);
  assert.match(JSON.stringify(model.requests), /quote does not appear/);
  assert.ok(model.requests.every(b => !b.tools.some(tool => tool.function.name === 'service-invoke')));
  assert.doesNotMatch(JSON.stringify([api.settings, report, api.logs()]), /loopback-test-key/);
  const root = path.join(dir, 'runtime', 'trace');
  const traces = (await readdir(root, { recursive: true })).filter(f => f.endsWith('.json'));
  assert.equal(traces.length, 3);
  const stored = JSON.parse(await readFile(path.join(root, traces[0]), 'utf8'));
  assert.ok(stored.steps.some((s: {planner: string}) => s.planner === 'langchain'));
});

for (const mode of ['fail', 'timeout', 'cancel'] as const) {
  test('真实模型连接的异常路径 · ' + mode, { timeout: 30000 }, async t => {
    const dir = await temp(t);
    const model = await modelServer(mode === 'fail' ? 'fail' : 'pause');
    t.after(model.close);
    const api = await server(dir, { ...model.config, REPOMAP_AGENT_TIMEOUT_MS: mode === 'timeout' ? '1000' : '15000' });
    t.after(api.close);
    const task = await api.submit({ input: api.settings.demo, ai: true });
    await model.received;
    const base = '/jobs/' + task.id;
    const done = mode === 'cancel' ? await api.get<Job>(base + '/cancel', {}) : await api.wait(task.id);
    assert.equal(done.status, mode === 'cancel' ? 'cancelled' : 'done');
    const report = await api.get<RepoReport>(base + '/report');
    assert.equal(report.sections.stack.status, 'ready');
    assert.equal(report.sections.architecture.status, mode === 'cancel' ? 'unavailable' : 'failed');
    if (mode !== 'cancel') assert.equal(report.runs[0]?.ended, mode === 'timeout' ? 'timeout' : 'error');
    assert.equal(model.requests.length, mode === 'cancel' ? 1 : 2);
    assert.doesNotMatch(JSON.stringify(report), /UPSTREAM_PRIVATE_ERROR|loopback-test-key/);
  });
}
