import fs from 'node:fs/promises';
import path from 'node:path';
import { exportHtml } from '../app/engine/export.ts';
import { options } from '../app/engine/options.ts';
import { Store } from '../app/engine/store.ts';

const [id, output] = process.argv.slice(2);
if (!id || id === '--help') {
  console.log('npm run export -- <分析编号> [输出.html]');
  if (!id) process.exitCode = 1;
} else {
  try {
    const store = new Store(options().dir);
    const report = await store.report(id);
    if (!report) throw new Error('找不到可导出的报告');
    const file = path.resolve(output || path.join(store.root, 'exports', id + '.html'));
    if (!/\.html?$/i.test(file)) throw new Error('请指定 .html 输出文件');
    const html = await exportHtml(report);
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.writeFile(file, html, { flag: 'wx', mode: 0o600 });
    console.log(file);
    console.log('离线报告包含引用的源码片段，分享前请检查。');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    console.error(code === 'EEXIST' ? '文件已存在，请换一个文件名' :
      code === 'ENOENT' ? '未找到资源，请先运行 npm run build' : (error as Error).message);
    process.exitCode = 1;
  }
}
