import type { HttpRoute } from '../analyzers/xeno-routes.ts';
import type { Report, ReportLanguage, AgentRunInfo, LanguageStat } from '../evidence/types.ts';

export type Stage = 'queue' | 'snapshot' | 'static' | 'architecture' | 'flows' | 'translate' | 'save';
export type Status = 'queued' | 'running' | 'cancelled' | 'failed' | 'done';
export const finished = (status: Status) => status === 'done' || status === 'failed' || status === 'cancelled';
export const base = '/api/repomap';

export interface StartRequest {
  input: string;
  language?: ReportLanguage;
  ai?: boolean;
}

export interface Job {
  id: string;
  name: string;
  input: string;
  source: 'local' | 'github';
  language: ReportLanguage;
  ai: boolean;
  status: Status;
  stage: Stage;
  createdAt: string;
  updatedAt: string;
  error?: string;
  /** 只发布已完整写入的版本。 */
  revision: number;
  summary?: {
    files: number;
    edges: number;
    commit?: string;
    claims: number;
    inferred: number;
    rejected: number;
    language?: string;
    elapsed: number;
  };
  activity?: { agent: string; round: number; skill?: string };
}

export interface ReportRun extends AgentRunInfo {
  steps: Array<{
    round: number;
    type: string;
    name: string;
    at: number;
    status?: string;
    ms?: number;
    file?: string;
    detail?: string;
  }>;
}

export interface RepoReport extends Report {
  /** 仅学习实验的导出副本标记为脚本模拟。 */
  demonstration?: boolean;
  primaryLanguages: LanguageStat[];
  routes: HttpRoute[];
  runs: ReportRun[];
  snapshot: {
    branch: string | null;
    textBytes: number;
    textFiles: number;
    skipped: { sensitive: number; symlinks: number; other: number };
  };
}

export interface Settings {
  roots: string[];
  demo: string;
  xeno: string;
  model?: { model: string; endpoint: string };
  hasGithubToken: boolean;
  limits: { maxFiles: number; maxTotalBytes: number; maxFileBytes: number };
}

export type Envelope<T> = { success: true; data: T } | { success: false; message: string; code?: number };
export const jobId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
