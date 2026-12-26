import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { TestContext } from 'node:test';
import { request } from '../app/shared/client.ts';
import { finished, type Job, type Settings, type StartRequest } from '../app/shared/contracts.ts';

export async function temp(t: Pick<TestContext, 'after'>) {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'xeno-repomap-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function freePort() {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = (s.address() as { port: number }).port;
  s.close();
  await once(s, 'close');
  return port;
}

export async function server(dir: string, environment: Record<string, string> = {}) {
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const env = { ...process.env, PORT: String(port), REPOMAP_DATA_DIR: dir, REPOMAP_ROOTS: path.resolve('..'),
    REPOMAP_API_KEY: '', REPOMAP_GITHUB_TOKEN: '', ...environment };
  const child = spawn(process.execPath, ['--experimental-strip-types', 'server.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', buf => { logs += buf; });
  child.stderr.on('data', buf => { logs += buf; });
  const close = async () => {
    if (child.exitCode !== null || child.signalCode) return;
    const waiting = once(child, 'exit');
    child.kill('SIGTERM');
    const timeout = setTimeout(() => child.kill('SIGKILL'), 4000).unref();
    await waiting;
    clearTimeout(timeout);
  };
  const get = <T>(route: string, data?: unknown) => request<T>(route, { origin, data, signal: AbortSignal.timeout(5000) });
  const submit = (data: StartRequest) => get<Job>('/jobs', data);
  const wait = async (id: string) => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const job = await get<Job>('/jobs/' + id);
      if (finished(job.status)) return job;
      await delay(30);
    }
    throw new Error('任务超时 ' + id);
  };
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && child.exitCode === null) {
    if (logs.includes('Xeno RepoMap  http')) {
      try {
        const settings = await get<Settings>('/settings');
        return { origin, settings, get, submit, wait, close, logs: () => logs };
      } catch { break; }
    }
    await delay(30);
  }
  await close();
  throw new Error('Xeno 启动失败 ' + logs.slice(-900));
}
