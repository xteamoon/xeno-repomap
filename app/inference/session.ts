import type { ReportLanguage, SectionKey } from '../evidence/types.ts';
import type { EvidenceLimits } from '../evidence/validator.ts';
import type { SnapshotReader } from '../repo/snapshot-reader.ts';
import type { StaticFacts } from './facts.ts';
import { buildDirectoryIndex, DEFAULT_READING_LIMITS, type DirectoryIndex, type ReadingLimits } from './reading.ts';
import { type SubmissionLimits, Submissions, type SubmittedKind } from './submissions.ts';
import type { TranslationJob } from './translations.ts';

import type { SkillContext } from '@xteamoon/xeno';

// 身份由任务服务在调用 app.ai.orchestrator.run 时创建，模型不能选择快照。
export type SkillRunContext = SkillContext;

/** Which part of the report each agent writes, and the prefix of its claim ids. */
const AGENT_SECTIONS: Record<string, { section: SectionKey; idPrefix: string; kinds: readonly SubmittedKind[] }> = {
  architect: { section: 'architecture', idPrefix: 'arch', kinds: ['component', 'relation'] },
  'flow-tracer': { section: 'flows', idPrefix: 'flow', kinds: ['flow', 'step'] },
};

export interface SessionInit {
  analysisId: string;
  snapshot: SnapshotReader;
  language: ReportLanguage;
  facts: StaticFacts;
  reading?: Partial<ReadingLimits>;
  evidence?: Partial<EvidenceLimits>;
  submissions?: Partial<SubmissionLimits>;
}

export class AnalysisSession {
  readonly analysisId: string;
  readonly snapshot: SnapshotReader;
  readonly language: ReportLanguage;
  readonly facts: StaticFacts;
  readonly index: DirectoryIndex;
  readonly reading: ReadingLimits;
  /** Set while the translator runs: what it was given and what it has submitted. */
  translation?: TranslationJob;
  private readonly byAgent = new Map<string, Submissions>();

  private readonly init: SessionInit;

  constructor(init: SessionInit) {
    this.init = init;
    this.analysisId = init.analysisId;
    this.snapshot = init.snapshot;
    this.language = init.language;
    this.facts = init.facts;
    this.index = buildDirectoryIndex(init.snapshot);
    this.reading = { ...DEFAULT_READING_LIMITS, ...init.reading };
  }

  /** The claims submitted by one agent. Undefined for an agent that does not submit claims. */
  submissionsOf(agentName: string | undefined): Submissions | undefined {
    const target = agentName === undefined ? undefined : AGENT_SECTIONS[agentName];
    if (agentName === undefined || !target) {
      return undefined;
    }
    let submissions = this.byAgent.get(agentName);
    if (!submissions) {
      submissions = new Submissions({
        idPrefix: target.idPrefix,
        section: target.section,
        kinds: target.kinds,
        source: this.snapshot,
        evidenceLimits: this.init.evidence,
        limits: this.init.submissions,
      });
      this.byAgent.set(agentName, submissions);
    }
    return submissions;
  }
}

const sessions = new Map<string, AnalysisSession>();

export function openSession(init: SessionInit): AnalysisSession {
  if (sessions.has(init.analysisId)) throw new Error('分析上下文重复');
  const session = new AnalysisSession(init);
  sessions.set(init.analysisId, session);
  return session;
}

export function closeSession(analysisId: string): void {
  sessions.delete(analysisId);
}

/** 用户身份仅用于内部任务分区，也用于 Xeno Trace 与 Memory 隔离。 */
export function runContextFor(analysisId: string): string {
  return 'repomap-' + analysisId;
}

export function sessionOf(ctx: SkillContext | undefined): AnalysisSession {
  ctx?.signal?.throwIfAborted();
  const session = ctx?.userId?.startsWith('repomap-') ? sessions.get(ctx.userId.slice(8)) : undefined;
  if (!session || !ctx?.runId || !ctx.agent) {
    throw new Error('This skill only works during an analysis.');
  }
  return session;
}
