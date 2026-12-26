import type { XenoApp } from 'xeno/types/app.ts';
import type { Middleware } from 'koa';

export default (app: XenoApp) => {
  // 在静态资源和 Xeno 的通用路由前校验来源，避免开放无关的通用 API。
  const guard: Middleware = async (ctx, next) => {
    const host = ctx.get('host');
    const origin = ctx.get('origin');
    const local = ['127.0.0.1:', 'localhost:'].some(prefix => host === prefix + process.env.PORT);
    const api = ctx.path.startsWith('/api/repomap/');
    if (!local || (origin && origin !== 'http://' + host) || (api && ctx.get('sec-fetch-site') === 'cross-site')) {
      ctx.status = 403;
      ctx.body = { success: false, message: '仅允许工作台同源访问' };
      return;
    }
    ctx.set('X-Content-Type-Options', 'nosniff');
    ctx.set('Referrer-Policy', 'no-referrer');
    ctx.set('X-Frame-Options', 'DENY');
    ctx.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    ctx.set('Cache-Control', api ? 'no-store' : 'no-cache');
    if (api) {
      if (ctx.get('x-repomap-client') !== 'xeno') {
        ctx.status = 403;
        ctx.body = { success: false, message: '缺少工作台请求头' };
        return;
      }
    } else if (!/^\/(?:dist\/[a-zA-Z0-9_.\/-]+|favicon\.svg)?$/.test(ctx.path) || ctx.path.includes('..')) {
      ctx.status = 404;
      ctx.body = 'Not found';
      return;
    }
    await next();
  };
  (app as unknown as { middleware: Middleware[] }).middleware.unshift(guard);
};
