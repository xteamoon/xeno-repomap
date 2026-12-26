import path from 'node:path';
import { Jobs } from '../app/engine/jobs.ts';
import { options } from '../app/engine/options.ts';

const args = process.argv.slice(2);
const target = args.find(arg => !arg.startsWith('--'));
if (!target || args.includes('--help')) {
  console.log('npm run analyze -- <本地目录或 GitHub 地址> [--en] [--json]');
  if (!target && !args.includes('--help')) process.exitCode = 1;
} else {
  const input = /^(?:[a-z]+:\/\/|git@|~\/)/i.test(target) ? target : path.resolve(target);
  const service = new Jobs(options(), undefined, false);
  try {
    const job = await service.start({ input, language: args.includes('--en') ? 'en' : 'zh' });
    const stop = () => { void service.stop(job.id); };
    process.once('SIGINT', stop);
    const result = await service.wait(job.id);
    process.off('SIGINT', stop);
    if (result.status !== 'done') throw new Error(result.error ?? '分析已停止');
    const file = path.join(service.store.folder(job.id), 'report.json');
    if (args.includes('--json')) console.log(JSON.stringify({ ...result, file }));
    else {
      console.log('分析完成 ·', job.name);
      console.log(result.summary?.files, '个文件 ·', result.summary?.edges, '条文件依赖 ·', result.summary?.claims, '条静态结论');
      console.log(file);
      console.log('启动工作台后可查看 http://127.0.0.1:' + (process.env.PORT || '8093') + '/#/report/' + job.id);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : '分析失败');
    process.exitCode = 1;
  }
}
