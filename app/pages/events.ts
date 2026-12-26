import { base, finished, type Job } from '../shared/contracts.ts';
import { headers, request } from '../shared/client.ts';

export async function follow(id: string, signal: AbortSignal, update: (job: Job) => void, fallback: () => void) {
  const path = '/jobs/' + id;
  try {
    // 原生 EventSource 无法带上 Xeno 请求头。
    const response = await fetch(base + path + '/events', { headers: headers(), signal, redirect: 'error' });
    if (!response.ok || !response.body) throw new Error('SSE unavailable');
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    try {
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const rows = (pending + chunk.value).split('\n');
        pending = rows.pop() ?? '';
        for (const row of rows) {
          if (!row.startsWith('data: ')) continue;
          const job = JSON.parse(row.slice(6)) as Job;
          if (signal.aborted) return;
          update(job);
          if (finished(job.status)) return;
        }
      }
    } finally { await reader.cancel().catch(() => {}); }
  } catch {
    if (signal.aborted) return;
  }
  if (signal.aborted) return;
  fallback();
  let failures = 0;
  while (!signal.aborted) {
    try {
      const job = await request<Job>(path, { signal });
      if (signal.aborted) return;
      update(job);
      failures = 0;
      if (finished(job.status)) return;
    } catch (err) {
      if (signal.aborted) return;
      if (++failures === 4) throw err;
    }
    await new Promise(resolve => setTimeout(resolve, 1100));
  }
}
