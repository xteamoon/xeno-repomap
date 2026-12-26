import type KoaRouter from 'koa-router';
import type { XenoApp } from 'xeno/types/app.ts';
import type { RepoController } from '../controller/repomap.ts';

export default (app: XenoApp, router: KoaRouter) => {
  const ctrl = app.controller.repomap as RepoController;
  router.get('/', ctrl.home.bind(ctrl));
  router.get('/api/repomap/settings', ctrl.settings.bind(ctrl));
  router.get('/api/repomap/jobs', ctrl.list.bind(ctrl));
  router.post('/api/repomap/jobs', ctrl.create.bind(ctrl));
  router.get('/api/repomap/jobs/:id', ctrl.status.bind(ctrl));
  router.get('/api/repomap/jobs/:id/events', ctrl.events.bind(ctrl));
  router.post('/api/repomap/jobs/:id/cancel', ctrl.cancel.bind(ctrl));
  router.get('/api/repomap/jobs/:id/report', ctrl.report.bind(ctrl));
  router.get('/api/repomap/jobs/:id/export', ctrl.export.bind(ctrl));
  router.get('/api/repomap/jobs/:id/file', ctrl.file.bind(ctrl));
};
