import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { RepoError } from '../repo/errors.ts';
import { assertLocalPathAllowed, parseRepoInput, type RepoSource } from '../repo/source.ts';
import { createSnapshot } from '../repo/snapshot.ts';
import { openSnapshot, type SnapshotReader } from '../repo/snapshot-reader.ts';
import { isSensitivePath } from '../repo/sensitive.ts';
import { finished, type Job, type RepoReport, type Stage, type StartRequest } from '../shared/contracts.ts';
import { type Options, publicSettings } from './options.ts';
import { staticReport, updateCounts, withhold } from './report.ts';
import { Store } from './store.ts';
import type { StaticAnalysis } from '../analyzers/static.ts';

export interface InferenceContext {
  report: RepoReport;
  analysis: StaticAnalysis;
  snapshot: SnapshotReader;
  signal: AbortSignal;
  stage(name: 'architecture' | 'flows' | 'translate'): Promise<void>;
  activity(value: NonNullable<Job['activity']>): void;
  checkpoint(): Promise<void>;
}
export type Inference = (ctx: InferenceContext) => Promise<void>;

interface Task {
  job: Job;
  source: RepoSource;
  cancel: AbortController;
}

export class Jobs {
  readonly store: Store;
  readonly settings;
  readonly ready: Promise<void>;
  private readonly options: Options;
  private readonly infer?: Inference;
  private readonly events = new EventEmitter();
  private readonly tasks = new Map<string, Task>();
  private readonly queue: Task[] = [];
  private running = 0;

  constructor(options: Options, infer?: Inference, recover = true) {
    this.options = options;
    this.settings = publicSettings(options);
    this.infer = infer;
    this.store = new Store(options.dir);
    this.ready = recover ? this.recover() : Promise.resolve();
  }

  private async recover() {
    for (const job of await this.store.list()) {
      if (finished(job.status)) continue;
      let error = '服务中断，未保存完整报告。';
      try {
        const report = await this.store.report(job.id);
        if (report) {
          for (const key of ['architecture', 'flows'] as const) {
            if (report.sections[key].status === 'pending') withhold(report, key, m => m.stopped());
          }
          updateCounts(job, report);
          await this.store.saveReport(report);
          job.revision++;
          error = '服务中断，已保留最后保存的结果。';
        } else {
          job.revision = 0;
          delete job.summary;
        }
      } catch {
        // 一份旧文件不可读不应影响其他报告。原始文件留在目录中以便手动检查。
        job.revision = 0;
        delete job.summary;
        error = '服务中断，报告已损坏或无法读取。已保留原文件，请重新分析。';
      }
      delete job.activity;
      await this.store.save({ ...job, status: 'failed', updatedAt: new Date().toISOString(), error });
    }
  }

  async start(request: StartRequest): Promise<Job> {
    await this.ready;
    if ((request.language !== undefined && request.language !== 'zh' && request.language !== 'en') ||
        (request.ai !== undefined && typeof request.ai !== 'boolean')) {
      throw new RepoError('INVALID_INPUT', 'language 只接受 zh 或 en，ai 需要布尔值。');
    }
    const source = await parseRepoInput(request.input);
    if (request.ai && (!this.options.model || !this.infer)) {
      throw new RepoError('INVALID_INPUT', '未配置可用的模型，请关闭 AI 分析或先配置模型。');
    }
    if (source.kind === 'local') {
      await assertLocalPathAllowed(source.path, { host: '127.0.0.1', localRoots: this.options.roots });
      const root = await realpath(this.store.root).catch(() => this.store.root);
      if (source.path === root || source.path.startsWith(root + path.sep) ||
          isSensitivePath(source.path.split(path.sep).join('/') + '/placeholder')) {
        throw new RepoError('INVALID_INPUT', '此目录被保留为私有数据，不能分析。');
      }
    }
    if (this.tasks.size >= this.options.slots + 8) throw new RepoError('TOO_LARGE', '任务队列已满，请稍后重试。');
    const now = new Date().toISOString();
    const job: Job = {
      id: randomUUID(), name: source.kind === 'local' ? path.basename(source.path) : source.owner + '/' + source.repo,
      input: source.kind === 'local' ? source.path : source.url, source: source.kind,
      language: request.language ?? 'zh', ai: Boolean(request.ai && this.infer && this.options.model),
      status: 'queued', stage: 'queue', createdAt: now, updatedAt: now, revision: 0,
    };
    const task = { job, source, cancel: new AbortController() };
    this.tasks.set(job.id, task);
    try { await this.store.save(job); }
    catch (error) { this.tasks.delete(job.id); throw error; }
    this.queue.push(task);
    setImmediate(() => this.next());
    return { ...job };
  }

  current(id: string): Job | undefined {
    const task = this.tasks.get(id);
    return task ? { ...task.job } : undefined;
  }

  subscribe(id: string, fn: (job: Job) => void) {
    this.events.on(id, fn);
    return () => { this.events.off(id, fn); };
  }

  async wait(id: string): Promise<Job> {
    const running = this.current(id);
    if (running && !finished(running.status)) {
      return new Promise(resolve => {
        const detach = this.subscribe(id, job => {
          if (finished(job.status)) { detach(); resolve(job); }
        });
      });
    }
    const result = running ?? await this.store.get(id);
    if (!result) throw new Error('找不到分析任务');
    return result;
  }

  async stop(id: string) {
    const task = this.tasks.get(id);
    if (!task || finished(task.job.status)) return this.store.get(id);
    task.cancel.abort();
    const index = this.queue.indexOf(task);
    if (index >= 0) {
      this.queue.splice(index, 1);
      task.job.status = 'cancelled';
      await this.publish(task.job);
      this.tasks.delete(id);
    }
    return this.wait(id);
  }

  async close() {
    await Promise.all([...this.tasks.keys()].map(id => this.stop(id)));
  }

  private next() {
    while (this.queue.length && this.running < this.options.slots) {
      const task = this.queue.shift()!;
      this.running++;
      void this.run(task).catch(() => {
        // 磁盘不可写时仍通知在线观察者，避免永远停在 running。
        this.events.emit(task.job.id, { ...task.job, status: 'failed', error: '无法写入分析数据' });
      }).finally(() => {
        this.tasks.delete(task.job.id);
        this.running--;
        this.next();
      });
    }
  }

  private async publish(job: Job) {
    job.updatedAt = new Date().toISOString();
    await this.store.save(job);
    this.events.emit(job.id, { ...job });
  }

  private async run({ job, source, cancel }: Task) {
    const { signal } = cancel;
    const { limits, githubToken, cloneTimeoutMs } = this.options;
    const destDir = this.store.snapshot(job.id);
    const stage = async (name: Stage) => {
      signal.throwIfAborted();
      job.stage = name;
      job.activity = undefined;
      await this.publish(job);
    };
    let saved = false;
    try {
      job.status = 'running';
      await stage('snapshot');
      await createSnapshot(source, { destDir, limits, cloneTimeoutMs, githubToken, signal, excludeRoot: this.store.root });
      await stage('static');
      const snapshot = await openSnapshot(destDir, signal);
      const { report, analysis } = await staticReport(job, snapshot);
      const checkpoint = async () => {
        signal.throwIfAborted();
        updateCounts(job, report);
        await this.store.saveReport(report);
        saved = true;
        job.revision++;
        await this.publish(job);
      };
      await checkpoint();
      if (job.ai && this.infer) {
        await this.infer({
          snapshot, report, analysis, signal, stage, checkpoint,
          activity: value => {
            if (signal.aborted || finished(job.status)) return;
            job.activity = value;
            this.events.emit(job.id, { ...job });
          },
        });
        await stage('save');
        await checkpoint();
      }
      signal.throwIfAborted();
      job.stage = 'save';
      job.status = 'done';
    } catch (error) {
      job.status = signal.aborted ? 'cancelled' : 'failed';
      if (!signal.aborted) {
        job.error = error instanceof RepoError ? error.message : '分析未完成，请检查文件权限、仓库内容或可用空间。';
      }
      if (saved) {
        const last = await this.store.report(job.id);
        if (last) {
          for (const key of ['architecture', 'flows'] as const) {
            if (last.sections[key].status === 'pending') withhold(last, key, m => m.stopped());
          }
          await this.store.saveReport(last);
          job.revision++;
        }
      }
    } finally {
      job.activity = undefined;
      await this.publish(job);
    }
  }
}
