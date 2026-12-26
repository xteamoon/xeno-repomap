import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Jobs } from '../app/engine/jobs.ts';
import { options } from '../app/engine/options.ts';
import { openSnapshot } from '../app/repo/snapshot-reader.ts';
import { temp } from './helpers.ts';

test('快照文本即使长度未变也不能被静默替换', async t => {
  const config = { ...options(), dir:await temp(t) };
  const jobs = new Jobs(config);
  const { id } = await jobs.start({input:config.demo});
  await jobs.wait(id);
  const folder = jobs.store.snapshot(id);
  const reader = await openSnapshot(folder);
  const file = 'app/router/orders.ts';
  const target = path.join(folder,'files',file);
  const before = await readFile(target,'utf8');
  await writeFile(target,before.replace('orders','ORDERS'));
  await assert.rejects(reader.readLines(file),/快照内容/);
});

test('恢复时忽略损坏的中断报告，保留受损文件并继续提供健康记录和新任务', async t => {
  const config = { ...options(), dir:await temp(t) };
  const jobs = new Jobs(config);
  const healthy = await jobs.wait((await jobs.start({input:config.demo})).id);
  const bad = await jobs.wait((await jobs.start({input:config.demo})).id);
  await jobs.store.save({ ...bad, status:'running' });
  const file = path.join(jobs.store.folder(bad.id),'report.json');
  await writeFile(file, '{');
  const restarted = new Jobs(config);
  await restarted.ready;
  const status = await restarted.store.get(bad.id);
  assert.equal(status?.status,'failed');
  assert.equal(status?.revision,0);
  assert.match(status?.error || '',/损坏/);
  assert.equal(await readFile(file,'utf8'),'{');
  assert.equal((await restarted.store.get(healthy.id))?.status,'done');
  assert.ok((await restarted.store.report(healthy.id))?.claims.length);
  const next = await restarted.start({input:config.demo});
  assert.equal((await restarted.wait(next.id)).status,'done');
});

test('格式错误的元信息不影响列表，只有版本号的文件不能作为完整报告返回', async t => {
  const config = { ...options(), dir:await temp(t) };
  const jobs = new Jobs(config);
  const first = await jobs.wait((await jobs.start({input:config.demo})).id);
  const second = await jobs.wait((await jobs.start({input:config.demo})).id);
  const dir = jobs.store.folder(second.id);
  await writeFile(path.join(dir,'meta.json'),JSON.stringify({...second,createdAt:null}));
  await writeFile(path.join(dir,'report.json'),JSON.stringify({id:second.id,schemaVersion:1}));
  await assert.rejects(jobs.store.report(second.id),/报告不完整/);
  assert.deepEqual((await jobs.store.list()).map(j=>j.id),[first.id]);
});
