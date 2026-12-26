import type { XenoApp } from 'xeno/types/app.ts';
import { Jobs } from '../engine/jobs.ts';
import { options } from '../engine/options.ts';
import { createInference, modelInfo } from '../inference/xeno-runner.ts';

// Xeno 先构造 Service 再挂载 app.ai。等框架完成装载后按需创建一次。
export default (app: XenoApp) => class RepoService {
  private instance?: Jobs;
  jobs() {
    if (this.instance) return this.instance;
    const config = options();
    config.model = modelInfo(app);
    const infer = config.model ? createInference(app.ai, config.model, config.agentTimeoutMs) : undefined;
    this.instance = new Jobs(config, infer);
    return this.instance;
  }
};

export type RepoService = InstanceType<ReturnType<typeof import('./repomap.ts').default>>;
