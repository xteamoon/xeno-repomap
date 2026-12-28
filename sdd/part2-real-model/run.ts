import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseEnv } from 'node:util';
import type { AiAppLike, AiRuntime, LlmModelConfig } from '@xteamoon/xeno';
import config from '../../config/config.default.ts';
import { Jobs } from '../../app/engine/jobs.ts';
import { options } from '../../app/engine/options.ts';
import { createInference, modelInfo } from '../../app/inference/xeno-runner.ts';
import { audit } from './audit.ts';
import { checkInput, withXeno } from './input.ts';
import { openSnapshot } from '../../app/repo/snapshot-reader.ts';

const require = createRequire(import.meta.url);
const [source, mode, ...extra] = process.argv.slice(2);
type Llm = { default: string; models: Record<string, LlmModelConfig> };
class ExperimentError extends Error {}

// 只取定义模型所需的字段，不导入其他业务的数据库、MCP、工具或代理配置。
function selectedModel(): LlmModelConfig | undefined {
  if (source === 'elpis-demo') {
    const { deepMerge } = require('@xteamoon/xeno/dist/xeno-core/utils/deep-merge.js');
    const base = require('../../../elpis-demo/config/config.default.js');
    const local = existsSync('../elpis-demo/config/config.local.js')
      ? require('../../../elpis-demo/config/config.local.js') : {};
    const llm: Llm = deepMerge(base.ai?.llm, local.ai?.llm ?? {});
    return llm?.models?.[llm.default];
  }
  if (source === 'repomap') {
    const values = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
    const value = (key: string) => (process.env[key] ?? values[key])?.trim();
    return { provider: 'openai-compatible', baseURL: value('REPOMAP_BASE_URL'),
      model: value('REPOMAP_MODEL'), apiKey: value('REPOMAP_API_KEY') };
  }
}

async function main() {
  if (!['elpis-demo', 'repomap'].includes(source) || extra.length || (mode && mode !== '--send')) {
    throw new ExperimentError('请指定 elpis-demo 或 repomap，只有显式追加 --send 才会请求模型');
  }
  const entry = selectedModel();
  const apiKey = entry?.apiKey?.trim();
  const model = entry?.model?.trim();
  const baseURL = entry?.baseURL?.trim();
  if (entry?.use || entry?.provider !== 'openai-compatible' || !apiKey || !model || !baseURL ||
      /^(?:x+|sk-\.{3}|sk-你的key|sk-your-key-here|loopback-test-key)$/i.test(apiKey) ||
      model === 'local-script' || model.includes(apiKey) || baseURL.includes(apiKey)) {
    throw new ExperimentError('未找到可用的真实模型配置，未发送请求。');
  }
  const llm = { default: 'repomap', models: { repomap: {
    ...config.ai.llm.models.repomap, model, apiKey, baseURL,
    timeoutMs: entry.timeoutMs ?? config.ai.llm.models.repomap.timeoutMs,
  } } };
  const app: AiAppLike & { ai?: AiRuntime } = {
    config: { ai: { ...config.ai, llm } }, service: {}, logger: { info() {}, error() {} },
  };
  const info = modelInfo(app);
  if (!info) throw new ExperimentError('模型地址或配置不符合 RepoMap 要求，未发送请求。');
  console.log('配置来源', source, '模型', info.model, '服务主机', info.endpoint);
  if (!mode) { console.log('仅检查配置，未发送请求。'); return; }

  await withXeno(async (input, _temp, commit, masked) => {
    // 直接装配 Xeno 原有的运行时。不监听端口，不让其他任务复用本次凭据。
    const runtime: { createAiRuntime(app: AiAppLike): AiRuntime } = require('@xteamoon/xeno/dist/app/ai/index.js');
    app.ai = runtime.createAiRuntime(app);
    const opts = { ...options(), roots: [input], model: info };
    const infer = createInference(app.ai, info, opts.agentTimeoutMs);
    const jobs = new Jobs(opts, async ctx => {
      await checkInput(ctx.snapshot, commit, masked, apiKey);
      await infer(ctx);
    }, false);
    try {
      await app.ai.ready;
      const { id } = await jobs.start({ input, ai: true, language: 'zh' });
      console.log('分析编号', id, 'Xeno', commit);
      let last = '';
      const detach = jobs.subscribe(id, job => {
        const state = [job.stage, job.activity?.round].filter(Boolean).join(' ');
        if (state === last) return;
        last = state;
        console.log(new Date().toISOString(), state);
      });
      const stop = () => { void jobs.stop(id); };
      process.once('SIGINT', stop);
      const job = await jobs.wait(id);
      process.off('SIGINT', stop);
      detach();
      const report = await jobs.store.report(id);
      if (!report || job.status !== 'done') throw new ExperimentError('分析未完成，请检查本机任务记录。');
      if (JSON.stringify(report).includes(apiKey)) throw new ExperimentError('报告疑含凭据，请勿导出。');
      console.log(JSON.stringify(await audit(report, await openSnapshot(jobs.store.snapshot(id))), null, 2));
      if (report.sections.architecture.status !== 'ready' || report.sections.flows.status !== 'ready' ||
          report.runs.some(r => r.ended !== 'completed')) process.exitCode = 2;
    } finally {
      await jobs.close();
      await app.ai.close();
    }
  });
}

process.umask(0o077);
main().catch(error => {
  // 不向控制台回显配置文件、上游错误栈或请求体。
  console.error(error instanceof ExperimentError ? error.message : '实验失败，请检查本地配置、输入和运行记录。');
  process.exitCode = 1;
});
