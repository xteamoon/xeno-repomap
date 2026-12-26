import md5 from 'md5';
import { base, type Envelope } from './contracts.ts';

/** Xeno 现有请求约定。这个公开的兼容签名不充当用户认证。 */
export function headers(): Record<string, string> {
  const time = String(Date.now());
  return {
    s_t: time, s_sign: md5('klx05hb3n1c9ujp8uhxbs2ikkiowp212_' + time),
    'X-RepoMap-Client': 'xeno',
  };
}

export async function request<T>(route: string, options: { origin?: string; data?: unknown; signal?: AbortSignal; method?: string } = {}): Promise<T> {
  const { origin = '', data, signal } = options;
  const response = await fetch(origin + base + route, {
    signal, redirect: 'error', method: options.method ?? (data === undefined ? 'GET' : 'POST'),
    headers: { ...headers(), ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('服务响应异常 (' + response.status + ')');
  const envelope = await response.json() as Envelope<T>;
  if (!envelope.success) throw new Error(envelope.message || '请求失败');
  return envelope.data;
}
