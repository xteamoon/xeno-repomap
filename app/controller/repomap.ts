import { readFile } from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import type { RouterContext } from 'koa-router';
import type { XenoApp } from 'xeno/types/app.ts';
import type { RepoService } from '../service/repomap.ts';
import { finished, type Job, type StartRequest } from '../shared/contracts.ts';
import { openSnapshot } from '../repo/snapshot-reader.ts';
import { RepoError } from '../repo/errors.ts';
import { exportHtml } from '../engine/export.ts';

function fail(ctx: RouterContext, message = '找不到分析记录', status = 404) {
  ctx.status = status;
  ctx.body = { success: false, code: status, message };
}

function send(ctx: RouterContext, data: unknown) {
  if (data === undefined) return fail(ctx);
  ctx.body = { success: true, data };
}

export default (app: XenoApp) => {
  const service = () => app.service.repomap as RepoService;
  return class RepoController {
    async home(ctx: RouterContext) {
      ctx.set('Cache-Control', 'no-store');
      ctx.type = 'html';
      try { ctx.body = await readFile('app/public/dist/index.html', 'utf8'); }
      catch { ctx.status = 503; ctx.body = '请先运行 npm run build 构建工作台。'; }
    }
    settings(ctx: RouterContext) { send(ctx, service().jobs().settings); }
    async list(ctx: RouterContext) {
      const jobs = service().jobs();
      await jobs.ready;
      send(ctx, await jobs.store.list());
    }
    async create(ctx: RouterContext) {
      const body = (ctx.request as unknown as {body?: StartRequest}).body;
      if (typeof body?.input !== 'string') return fail(ctx, '请填写仓库地址', 400);
      try {
        const job = await service().jobs().start(body);
        ctx.status = 202;
        send(ctx, job);
      } catch (error) {
        if (error instanceof RepoError) return fail(ctx, error.message, 400);
        fail(ctx, '无法创建任务，请检查数据目录权限。', 500);
      }
    }
    async status(ctx: RouterContext) {
      const jobs = service().jobs();
      send(ctx, jobs.current(ctx.params.id) ?? await jobs.store.get(ctx.params.id));
    }
    async cancel(ctx: RouterContext) { send(ctx, await service().jobs().stop(ctx.params.id)); }
    async report(ctx: RouterContext) {
      try { send(ctx, await service().jobs().store.report(ctx.params.id)); }
      catch { fail(ctx, '无法读取报告，请检查文件或重新分析。', 409); }
    }
    async export(ctx: RouterContext) {
      const report = await service().jobs().store.report(ctx.params.id).catch(() => null);
      if (report === null) return fail(ctx, '无法读取报告，请检查文件或重新分析。', 409);
      if (!report) return fail(ctx);
      ctx.attachment('repomap-' + report.id + '.html');
      ctx.type = 'html';
      ctx.body = await exportHtml(report);
    }
    async file(ctx: RouterContext) {
      const jobs = service().jobs();
      const id = ctx.params.id;
      const file = ctx.query.path;
      const start = Number(ctx.query.start ?? 1);
      if (typeof file !== 'string' || !Number.isSafeInteger(start) || start < 1) return fail(ctx, '文件参数无效', 400);
      const job = await jobs.store.get(id);
      if (!job?.revision) return fail(ctx);
      try {
        const snapshot = await openSnapshot(jobs.store.snapshot(id));
        const item = snapshot.file(file);
        if (!item || item.kind !== 'text') return fail(ctx, '快照中没有可读取的文件');
        const lines = await snapshot.readLines(file);
        send(ctx, { file, start, total: lines.length, lines: lines.slice(start - 1, start + 199).map(line => line.slice(0, 1600)) });
      } catch { fail(ctx, '快照内容已改变或无法读取，请重新分析。', 409); }
    }
    async events(ctx: RouterContext) {
      const jobs = service().jobs();
      const id = ctx.params.id;
      const saved = await jobs.store.get(id);
      if (!saved) return fail(ctx);
      const stream = new PassThrough();
      ctx.set('Content-Type', 'text/event-stream; charset=utf-8');
      ctx.set('Cache-Control', 'no-cache, no-transform');
      ctx.set('X-Accel-Buffering', 'no');
      ctx.body = stream;
      const ping = setInterval(() => { if (!stream.writableNeedDrain) stream.write(': keepalive\n\n'); }, 12000);
      const unsubscribe = jobs.subscribe(id, write);
      function release() { clearInterval(ping); unsubscribe(); }
      function write(job: Job) {
        const terminal = finished(job.status);
        if (stream.destroyed || stream.writableEnded) return release();
        // 慢客户端只跳过中间快照，终态总是发送。
        if (stream.writableNeedDrain && !terminal) return;
        stream.write('event: ' + (terminal ? 'done' : 'progress') + '\ndata: ' + JSON.stringify(job) + '\n\n');
        if (terminal) { release(); stream.end(); }
      }
      ctx.res.once('close', release);
      stream.once('close', release);
      if (jobs.current(id)) write(jobs.current(id)!);
      else write(await jobs.store.get(id) ?? saved);
    }
  };
};

export type RepoController = InstanceType<ReturnType<typeof import('./repomap.ts').default>>;
