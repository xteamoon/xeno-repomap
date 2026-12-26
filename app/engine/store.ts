import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { parseReport } from '../evidence/report.ts';
import { jobId, type Job, type RepoReport } from '../shared/contracts.ts';

async function atomic(file: string, value: unknown) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(tmp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    await fs.rename(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** 公开 API 不允许传入直接拼接的文件名。所有大文件用 UUID 目录与固定文件名定位。 */
export class Store {
  readonly root: string;
  constructor(root: string) { this.root = path.resolve(root); }

  folder(id: string) {
    if (!jobId.test(id)) throw new Error('无效的分析编号');
    return path.join(this.root, 'analyses', id);
  }
  snapshot(id: string) { return path.join(this.folder(id), 'snapshot'); }

  async save(job: Job) {
    const folder = this.folder(job.id);
    await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    await atomic(path.join(folder, 'meta.json'), job);
  }

  async saveReport(report: RepoReport) {
    await atomic(path.join(this.folder(report.id), 'report.json'), report);
  }

  async get(id: string): Promise<Job | undefined> {
    if (!jobId.test(id)) return;
    try {
      const job = JSON.parse(await fs.readFile(path.join(this.folder(id), 'meta.json'), 'utf8')) as Job;
      if (job.id !== id) throw new Error('分析信息和目录不匹配');
      if (typeof job.createdAt !== 'string' || !Number.isFinite(Date.parse(job.createdAt)) ||
          typeof job.name !== 'string' || !Number.isSafeInteger(job.revision) ||
          !['queued','running','cancelled','failed','done'].includes(job.status)) {
        throw new Error('分析信息不完整');
      }
      return job;
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }

  async report(id: string): Promise<RepoReport | undefined> {
    if (!jobId.test(id)) return;
    try {
      const report = parseReport(JSON.parse(await fs.readFile(path.join(this.folder(id), 'report.json'), 'utf8'))) as RepoReport;
      if (report.id !== id) throw new Error('报告与请求的分析不匹配');
      if (!report.repo?.name || !report.sections?.stack?.data || !report.sections.structure?.data ||
          !report.sections.architecture || !report.sections.flows || !report.sections.dependencies || !report.sections.setup ||
          !report.stats?.claims || !report.snapshot || !Array.isArray(report.claims) || !Array.isArray(report.graphs) ||
          !Array.isArray(report.routes) || !Array.isArray(report.runs) || !Array.isArray(report.snippets) ||
          !Array.isArray(report.primaryLanguages) || !Array.isArray(report.rejected)) {
        throw new Error('报告不完整');
      }
      return report;
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }

  async list(): Promise<Job[]> {
    let ids: string[];
    try { ids = (await fs.readdir(path.join(this.root, 'analyses'))).filter(id => jobId.test(id)); }
    catch (error) { if (missing(error)) return []; throw error; }
    const result: Job[] = [];
    for (let i = 0; i < ids.length; i += 24) {
      const group = await Promise.allSettled(ids.slice(i, i + 24).map(id => this.get(id)));
      for (const item of group) {
        if (item.status === 'fulfilled' && item.value) result.push(item.value);
        if (item.status === 'rejected') console.warn('发现不可读的任务记录，已跳过。');
      }
    }
    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
