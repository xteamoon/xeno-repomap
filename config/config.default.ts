import path from 'node:path';
import { options } from '../app/engine/options.ts';

const { dir } = options();

export default {
  name: 'xeno-repomap',
  ai: {
    llm: {
      default: 'repomap',
      models: {
        repomap: {
          provider: 'openai-compatible',
          apiKey: process.env.REPOMAP_API_KEY?.trim() ?? '',
          baseURL: process.env.REPOMAP_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          model: process.env.REPOMAP_MODEL || 'qwen4-max',
          timeoutMs: 90000,
        },
      },
    },
    runtime: { maxIterations: 60, maxDelegateDepth: 0 },
    store: {
      trace: { path: path.join(dir, 'runtime', 'trace') },
      memory: { path: path.join(dir, 'runtime', 'memory') },
      vector: { path: path.join(dir, 'runtime', 'vector') },
    },
  },
};
