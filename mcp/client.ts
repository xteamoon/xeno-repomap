import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { request } from '../app/shared/client.ts';
import { type Job, type RepoReport } from '../app/shared/contracts.ts';
import { maskText, shareable } from '../app/shared/sharing.ts';

export function endpoint(value = process.env.REPOMAP_URL || 'http://127.0.0.1:8093') {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):[1-9]\d{0,4}\/?$/.test(value)) {
    throw new Error('REPOMAP_URL 只接受带端口的本机工作台地址。');
  }
  const url = new URL(value);
  return 'http://127.0.0.1:' + (url.port || '80');
}

export async function call<T>(route: string, data?: unknown) {
  const origin = endpoint();
  try {
    return await request<T>(route, { origin, data, signal: AbortSignal.timeout(20000) });
  } catch (error) {
    if (error instanceof TypeError || (error as Error).name === 'TimeoutError') {
      throw new Error('无法连接工作台 ' + origin + '，请在 xeno-repomap 目录执行 npm start，并核对 REPOMAP_URL。');
    }
    throw error;
  }
}

export function status(job: Job) {
  const { input: _path, ...safe } = job;
  return { ...safe, url: endpoint() + '/#/report/' + job.id };
}

export async function report(id: string) {
  const route = '/jobs/' + id;
  const job = await call<Job>(route);
  if (!job.revision) throw new Error('报告还不可用。当前状态 ' + job.status + (job.error ? ' · ' + job.error : ''));
  return shareable(await call<RepoReport>(route + '/report'));
}

export function page<T>(items: T[], offset: number, limit: number) {
  return { total: items.length, offset, items: items.slice(offset, offset + limit),
    ...(offset + limit < items.length ? { nextOffset: offset + limit } : {}) };
}

export async function result(fn: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const data = await fn();
    const text = JSON.stringify(data, (_key, value) => typeof value === 'string' ? maskText(value) : value);
    return { content: [{ type: 'text', text }], structuredContent: JSON.parse(text) };
  } catch (error) {
    const message = error instanceof Error ? error.message : '工具请求失败';
    return { isError: true, content: [{ type: 'text', text: maskText(message) }] };
  }
}
