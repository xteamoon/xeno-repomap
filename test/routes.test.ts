import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRoutes } from '../app/analyzers/xeno-routes.ts';
import { validateClaims } from '../app/evidence/validator.ts';
import { splitLines, type SnapshotReader } from '../app/repo/snapshot-reader.ts';
import { readFile } from 'node:fs/promises';

function reader(mapping: Record<string, string>): SnapshotReader {
  const files = Object.entries(mapping).map(([path, code]) => ({ path, kind: 'text' as const, lines: splitLines(code).length, size: code.length }));
  return {
    manifest: { files } as SnapshotReader['manifest'],
    file: name => files.find(file => file.path === name),
    isDirectory: () => false,
    readLines: async file => splitLines(mapping[file]!),
  };
}

test('Xeno 路由支持 bind、包装函数、类型断言和 getService() 闭包，证据含调用和定义', async () => {
  const inputs: Record<string, string> = {};
  for (const f of ['app/router/orders.ts', 'app/controller/order-list.ts', 'app/service/orders.ts']) {
    inputs[f] = await readFile('fixtures/xeno-shop/' + f, 'utf8');
  }
  const snapshot = reader(inputs);
  const { routes, claims } = await analyzeRoutes(snapshot);
  assert.deepEqual(routes.map(r => [r.method, r.path, r.controller?.name, r.services.map(s => s.name)]), [
    ['GET', '/api/orders', 'orderList.list', ['orders.list']],
    ['POST', '/api/orders', 'orderList.create', ['orders.create']],
    ['GET', '/api/ping', undefined, []],
  ]);
  assert.equal(routes[0].entry.line, 5);
  assert.equal(routes[0].controller?.line, 6);
  assert.equal(routes[0].services[0].line, 2);
  const evidence = claims.find(c => c.id === routes[0].services[0].claimId)?.evidence;
  assert.deepEqual(evidence?.map(e => [e.file, e.startLine]), [['app/controller/order-list.ts', 7], ['app/service/orders.ts', 2]]);
  assert.deepEqual((await validateClaims(claims, snapshot)).rejected, []);
});

test('同名方法、动态路由、嵌套模块和作用域不能凭名称猜连线', async () => {
  const snapshot = reader({
    'api/app/router/one.ts': `export default (app: any, router: any) => {
      const a = app.controller.nested.first as any;
      router.get('/a', ctx => a.list(ctx));
      router.get('/b', ctx => a[key](ctx));
      router.post(runtimePath, a.list);
      router.post('/c', a.absent);
      router.delete('/d', ctx => app.controller.other.list(ctx));
      router.get('/shadow', (a) => a.list());
    }`,
    'api/app/controller/nested/first.ts': `export default (app) => class A { list(ctx) { (app.service.book as any).find() } }`,
    'api/app/controller/other.ts': `export default () => class B { list() {} }`,
    'api/app/service/book.ts': `export default () => class Book { find() {} }`,
    'app/service/book.ts': `export default () => class Wrong { find() {} }`,
  });
  const { routes } = await analyzeRoutes(snapshot);
  assert.deepEqual(routes.map(r => r.controller?.name), ['nested.first.list', undefined, undefined, 'other.list', undefined]);
  assert.equal(routes[0]?.services[0]?.file, 'api/app/service/book.ts');
});

test('安全读取 Xeno 的页面别名，忽略运行时配置', async () => {
  const { JsResolver } = await import('../app/analyzers/deps/js/resolve.ts');
  const snapshot = reader({
    'xeno-core/index.ts': 'export {}',
    'app/pages/store/index.js': 'export default {}',
    'app/vite/config/vite.base.ts': `throw Error('must never run'); const alias = {
      $xenoStore: path.resolve(XENO_PAGES, './store'),
      $xenoPages: XENO_PAGES,
      $xenoOther: path.resolve(XENO_PAGES, process.env.OTHER),
    };`,
  });
  const lookup = await JsResolver.create(snapshot);
  const target = { type: 'file', path: 'app/pages/store/index.js' };
  assert.deepEqual(lookup.resolve('test.ts', '$xenoStore'), target);
  assert.deepEqual(lookup.resolve('test.ts', '$xenoPages/store'), target);
  assert.equal(lookup.resolve('test.ts', '$xenoOther').type, 'unresolved');
  assert.equal(lookup.resolve('test.ts', '$xenoPages/../../xeno-core/index.ts').type, 'unresolved');
});
