import type { XenoApp } from 'xeno/types/app.ts';
import { Jobs } from '../engine/jobs.ts';
import { options } from '../engine/options.ts';

// Xeno 先构造 Service 再挂载 app.ai。等框架完成装载后按需创建一次。
export default (_app: XenoApp) => class RepoService {
  private instance?: Jobs;
  jobs() {
    return this.instance ??= new Jobs(options());
  }
};

export type RepoService = InstanceType<ReturnType<typeof import('./repomap.ts').default>>;
