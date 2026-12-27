import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import { options } from '../../app/engine/options.ts';
import { Store } from '../../app/engine/store.ts';
import { buildSnippets } from '../../app/evidence/snippets.ts';
import { validateClaims } from '../../app/evidence/validator.ts';
import { openSnapshot, type SnapshotReader } from '../../app/repo/snapshot-reader.ts';
import type { RepoReport } from '../../app/shared/contracts.ts';

// 复验的是引用、归属与连线。引用所在的代码能否证明模型的解释，仍要读调用点。
export async function audit(report: RepoReport, source: SnapshotReader) {
  assert.equal(report.repo.contentDigest, source.manifest.contentDigest, '报告和快照不匹配');
  assert.equal(report.repo.commit, source.manifest.commit, '提交不匹配');
  const claims = report.claims.filter(c => c.source === 'inferred');
  assert.equal(claims.length, report.stats.claims.inferred);
  const checked = await validateClaims(claims, source, { allowedSources: ['inferred'] });
  assert.equal(checked.rejected.length, 0, '存在无法在快照中复验的引用');
  assert.ok(isDeepStrictEqual(await buildSnippets(report.claims, source), report.snippets),
    '离线代码片段与快照不匹配');
  const byId = new Map(claims.map(c => [c.id, c]));
  const used = new Set<string>();
  const unresolved = new Set<string>();
  const { architecture, flows } = report.sections;
  function link(id: string | undefined, agent: 'architect' | 'flow-tracer') {
    assert.ok(id && byId.has(id), '图引用了缺失的模型结论');
    const run = report.runs.find(r => r.agent === agent);
    assert.ok(run, '缺少对应的 Agent 记录');
    // 被中断的阶段可能已保存了部分提交，却未返回最终 runId。
    if (!run.runId && run.ended !== 'completed') unresolved.add(id);
    else assert.equal(byId.get(id)!.runId, run.runId, '结论和 Agent 运行编号不符');
    used.add(id);
  }
  const graphs = report.graphs.filter(g => g.kind !== 'dependencies');
  assert.deepEqual(graphs.map(g => g.id).sort(), [...architecture.graphIds, ...flows.graphIds].sort());
  assert.equal(graphs.filter(g => g.kind === 'flow').length, flows.data?.flows.length ?? 0);
  assert.equal(graphs.filter(g => g.kind === 'architecture').length, architecture.status === 'ready' ? 1 : 0);
  for (const graph of graphs) {
    const nodes = new Set(graph.nodes.map(n => n.id));
    assert.equal(nodes.size, graph.nodes.length);
    for (const edge of graph.edges) assert.ok(nodes.has(edge.from) && nodes.has(edge.to), '箭头端点缺失');
    if (graph.kind === 'architecture') {
      assert.equal(graph.nodes.length, architecture.data?.components);
      assert.equal(graph.edges.length, architecture.data?.relations);
      for (const item of [...graph.nodes, ...graph.edges]) link(item.claimId, 'architect');
      continue;
    }
    const flow = flows.data?.flows.find(f => f.graphId === graph.id);
    assert.ok(flow && flow.steps >= 2 && flow.steps === graph.nodes.length, '流程步数不一致');
    link(flow.claimId, 'flow-tracer');
    const orders = graph.nodes.map(node => Number(/^(\d+)\. /.exec(node.label)?.[1]));
    assert.equal(orders[0], 1, '缺少流程入口');
    let gaps = 0;
    for (const [i, node] of graph.nodes.entries()) {
      link(node.claimId, 'flow-tracer');
      if (i === 0) continue;
      assert.ok(orders[i] > orders[i - 1], '流程顺序错误');
      if (orders[i] !== orders[i - 1] + 1) { gaps++; continue; }
      assert.ok(graph.edges.some(e => e.from === graph.nodes[i - 1].id && e.to === node.id &&
        e.claimId === node.claimId), '流程箭头没有指向下一步及其证据');
    }
    assert.equal(gaps, flow.gaps);
    assert.equal(graph.edges.length, flow.steps - 1 - gaps, '存在多余的流程箭头');
  }
  assert.equal(used.size, claims.length, '存在未被图或流程标题使用的模型结论');
  const citations = claims.flatMap(c => c.evidence);
  return {
    commit: report.repo.commit, digest: report.repo.contentDigest,
    runs: report.runs.map(({ agent, model, ended, modelCalls, skillCalls, durationMs }) =>
      ({ agent, model, ended, plans: modelCalls, skills: skillCalls, durationMs })),
    architecture: { status: architecture.status, components: architecture.data?.components ?? 0,
      relations: architecture.data?.relations ?? 0, submissions: architecture.data?.submissions },
    flows: { status: flows.status, shown: flows.data?.flows.map(({ steps, gaps }) => ({ steps, gaps })) ?? [],
      incomplete: flows.data?.incomplete, submissions: flows.data?.submissions },
    inferred: checked.accepted.length, citations: citations.length, files: new Set(citations.map(e => e.file)).size,
    unlinkedRuns: unresolved.size, untranslated: report.translations?.[report.language === 'zh' ? 'en' : 'zh']?.untranslated,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const store = new Store(options().dir);
  const id = process.argv[2];
  assert.ok(id, '请指定已保存的 Xeno AI 报告编号');
  const job = await store.get(id);
  const report = await store.report(id);
  assert.ok(job?.ai && report && !report.demonstration && report.repo.name === 'xeno' &&
    report.runs.length && report.runs.every(r => r.model !== 'local-script'), '需要 Xeno 的非演示 AI 报告编号');
  console.log(JSON.stringify(await audit(report, await openSnapshot(store.snapshot(id))), null, 2));
}
