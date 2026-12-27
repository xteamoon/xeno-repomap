import path from 'node:path';
import { Jobs } from '../../app/engine/jobs.ts';
import { options } from '../../app/engine/options.ts';
import { openSnapshot } from '../../app/repo/snapshot-reader.ts';
import { checkInput, withXeno } from './input.ts';

// 无模型、无外部请求，临时副本及本次静态任务随实验退出一起删除。
await withXeno(async (input, temp, commit, masked) => {
  const jobs = new Jobs({ ...options(), roots: [input], dir: path.join(temp, 'data') }, undefined, false);
  try {
    const job = await jobs.wait((await jobs.start({ input, ai: false, language: 'zh' })).id);
    const report = await jobs.store.report(job.id);
    if (!report || job.status !== 'done') throw new Error('无法生成静态对照');
    const snapshot = await openSnapshot(jobs.store.snapshot(job.id));
    await checkInput(snapshot, commit, masked);
    console.log(JSON.stringify({
      commit, maskedFiles: masked, digest: report.repo.contentDigest, ...snapshot.manifest.totals,
      dependencyEdges: job.summary?.edges, claims: report.stats.claims, routes: report.routes.length,
      controllers: report.routes.filter(r => r.controller).length,
      services: report.routes.filter(r => r.services.length).length, runs: report.runs.length,
    }, null, 2));
  } finally {
    await jobs.close();
  }
});
