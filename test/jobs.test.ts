import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Jobs } from '../app/engine/jobs.ts';
import { options } from '../app/engine/options.ts';
import { temp } from './helpers.ts';

test('停止排队中的任务，运行中的任务通过中止信号退出并保留阶段报告', async t => {
  const dir = await temp(t);
  const config = { ...options(), dir, slots: 1, model: { endpoint: 'localhost', model: 'test' } };
  const entered = Promise.withResolvers<void>();
  const jobs = new Jobs(config, async ({ signal, stage }) => {
    await stage('architecture');
    entered.resolve();
    await once(signal, 'abort');
    signal.throwIfAborted();
  });
  t.after(() => jobs.close());
  const first = await jobs.start({ input: config.demo, ai: true });
  await entered.promise;
  const second = await jobs.start({ input: config.demo });
  assert.equal((await jobs.stop(second.id))?.status, 'cancelled');
  assert.equal(await jobs.store.report(second.id), undefined);
  assert.equal((await jobs.stop(first.id))?.status, 'cancelled');
  const report = await jobs.store.report(first.id);
  assert.equal(report?.sections.structure.status, 'ready');
  assert.equal(report?.sections.architecture.status, 'unavailable');
  assert.equal(report?.sections.flows.status, 'unavailable');
  const third = await jobs.start({ input: config.demo, language: 'en' });
  assert.equal((await jobs.wait(third.id)).status, 'done');
  assert.ok((await jobs.store.report(third.id))?.translations?.zh?.steps.install);
});

test('无命令和依赖声明的目录仍生成报告，技术栈主语言排除 SDD 和示例', async t => {
  const root = await temp(t);
  await mkdir(path.join(root, 'sdd'));
  await writeFile(path.join(root, 'sdd', 'large.html'), '<p>doc</p>\n'.repeat(200));
  await writeFile(path.join(root, 'entry.ts'), 'export const x = true;');
  const jobs = new Jobs({ ...options(), dir: path.join(root, 'my-runtime'), roots: [root] });
  const job = await jobs.start({ input: root });
  const status = await jobs.wait(job.id);
  assert.equal(status.summary?.language, 'TypeScript');
  const report = await jobs.store.report(job.id);
  assert.equal(report?.sections.structure.data?.totals.files, 2);
  assert.equal(report?.sections.setup.status, 'unavailable');
  assert.equal(report?.sections.stack.data?.languages[0]?.name, 'HTML');
  await assert.rejects(jobs.start({ input: jobs.store.root }), /私有/);
});
