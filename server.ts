import { createRequire } from 'node:module';
import type { XenoApp, XenoOptions } from './app/types/xeno.ts';
import type { RepoService } from './app/service/repomap.ts';

// 工作台有本机文件权限，只开放 IPv4 回环地址。
process.env.IP = '127.0.0.1';
process.env.PORT ||= '8093';
process.env._ENV ||= 'local';
if (!/^\d+$/.test(process.env.PORT) || +process.env.PORT > 65535 || +process.env.PORT < 1) throw new Error('PORT 无效');
// Xeno 运行时从 index.cjs 导出 serverStart，当前 public.d.ts 只声明了 AI 类型。
const runtime: { serverStart(input: XenoOptions): XenoApp } = createRequire(import.meta.url)('@xteamoon/xeno');
const app = runtime.serverStart({ name: 'Xeno RepoMap', homePage: '/' });
const service = app.service.repomap as RepoService;
await Promise.all([app.ai.ready, service.jobs().ready]);
console.log('Xeno RepoMap  http://127.0.0.1:' + process.env.PORT);
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await service.jobs().close();
  await app.ai.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
