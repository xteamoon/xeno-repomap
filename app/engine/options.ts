import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Settings } from '../shared/contracts.ts';

export interface Options extends Settings {
  dir: string;
  githubToken?: string;
  slots: number;
  cloneTimeoutMs: number;
  agentTimeoutMs: number;
}

export function options(): Options {
  const roots = (process.env.REPOMAP_ROOTS || '..').split(path.delimiter)
    .map(p => p.trim()).filter(Boolean).map(p => path.resolve(p));
  if (!roots.length) throw new Error('REPOMAP_ROOTS 需要至少一个根目录');
  const githubToken = process.env.REPOMAP_GITHUB_TOKEN?.trim();
  return {
    roots,
    dir: path.resolve(process.env.REPOMAP_DATA_DIR || '.xeno-repomap'),
    demo: path.resolve('fixtures/xeno-shop'),
    // 仅用于快速选择分析目标。运行时框架始终从 npm 加载。
    xeno: path.resolve(process.env.REPOMAP_XENO_DIR || '../xeno'),
    limits: { maxFiles: 20000, maxFileBytes: 1024 ** 2, maxTotalBytes: 100 * 1024 ** 2 },
    slots: 2, cloneTimeoutMs: 180000,
    agentTimeoutMs: Math.max(100, Math.min(1800000, Math.trunc(Number(process.env.REPOMAP_AGENT_TIMEOUT_MS)) || 600000)),
    hasGithubToken: Boolean(githubToken), githubToken,
  };
}

/** 只给 Web 和 MCP 展示明确允许公开的字段。 */
export function publicSettings({ roots, demo, xeno, limits, hasGithubToken, model }: Options): Settings {
  const permitted = (file: string) => roots.some(root => {
    const sub = path.relative(root, file);
    return !sub.startsWith('..') && !path.isAbsolute(sub);
  });
  const hasXenoSource = permitted(xeno) && existsSync(path.join(xeno, 'package.json'));
  return { roots, demo: permitted(demo) ? demo : '', xeno: hasXenoSource ? xeno : '', limits, hasGithubToken, model };
}
