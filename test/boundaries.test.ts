import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createSnapshot } from '../app/repo/snapshot.ts';
import { openSnapshot } from '../app/repo/snapshot-reader.ts';
import { isSensitivePath } from '../app/repo/sensitive.ts';

const limits = { maxFiles: 100, maxFileBytes: 2000, maxTotalBytes: 10000 };

test('本机私有配置、运行文件与密钥文件被隔离，示例配置可读', () => {
  for (const file of ['config/config.local.ts', 'config.local.js', 'cfg/Config.LOCAL.cjs', '.env.rc',
    '.xeno-repomap/repos/secret.ts', '.xeno/trace/log.json', 'data/users.db', 'secure.sqlite-wal']) {
    assert.equal(isSensitivePath(file), true, file);
  }
  for (const file of ['config/config.local.example.ts', 'config/config.default.ts', 'data/index.ts']) {
    assert.equal(isSensitivePath(file), false, file);
  }
});

test('快照拒绝以符号链接替换已跟踪目录，修改工作区不改变快照', async (t) => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'xeno-boundary-')));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'app');
  const destDir = path.join(tmp, 'snapshot');
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args]);
  git('init','-q');
  await fs.writeFile(path.join(dir, 'src', 'foo.ts'), 'local');
  await fs.writeFile(path.join(dir, 'index.ts'), 'original');
  git('add', '.');
  await fs.rename(path.join(dir, 'src'), path.join(tmp, 'moved'));
  await fs.symlink(path.join(tmp, 'moved'), path.join(dir, 'src'));
  const source = { kind: 'local', path: dir } as const;
  const manifest = await createSnapshot(source, { destDir, limits, cloneTimeoutMs: 2000 });
  assert.deepEqual(manifest.files.map(file => file.path), ['index.ts']);
  await fs.writeFile(path.join(dir, 'index.ts'), 'modified');
  const reader = await openSnapshot(destDir);
  assert.deepEqual(await reader.readLines('index.ts'), ['original']);
  const controller = new AbortController();
  controller.abort(new Error('stopped'));
  await assert.rejects(createSnapshot(source, { destDir: destDir + '-cancel', limits, cloneTimeoutMs: 2000, signal: controller.signal }), /stopped/);
  await assert.rejects(fs.stat(destDir + '-cancel'), { code: 'ENOENT' });
});
