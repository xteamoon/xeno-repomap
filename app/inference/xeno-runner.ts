import type { AiRuntime, Step, LlmModelConfig } from 'xeno';
import type { XenoApp } from 'xeno/types/app.ts';
import { messagesFor } from '../analyzers/messages.ts';
import { buildSnippets } from '../evidence/snippets.ts';
import type { Inference, InferenceContext } from '../engine/jobs.ts';
import { other, withhold } from '../engine/report.ts';
import type { ReportRun, RepoReport, Settings } from '../shared/contracts.ts';
import { assembleArchitecture } from './architecture.ts';
import { buildStaticFacts } from './facts.ts';
import { assembleFlows } from './flows.ts';
import { closeSession, openSession, runContextFor } from './session.ts';
import { TranslationJob, translationTask, type TranslationSource } from './translations.ts';

type Model = NonNullable<Settings['model']>;
type ModelConfig = { llm?: { default?: string; models?: Record<string, LlmModelConfig> } };

export function modelInfo(app: XenoApp): Model | undefined {
  const llm = (app.config.ai as ModelConfig | undefined)?.llm;
  const entry = llm?.models?.[llm.default ?? ''];
  const key = entry?.apiKey?.trim();
  if (!key || ['xxxx', 'sk-...', 'sk-你的key', 'sk-your-key-here'].includes(key) || !entry?.model || !entry.baseURL) return;
  try {
    const url = new URL(entry.baseURL);
    if (url.username || url.password || url.hash || url.search) return;
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return;
    return { model: entry.model, endpoint: url.host };
  } catch { return; }
}

/** 页面回放只保留动作、文件与接收/拒绝数量。原始工具回执由 Xeno 在本机保存。 */
function summarize(step: Step, ctx: InferenceContext): ReportRun['steps'][number] {
  const { at, round, type, name, status, ms } = step;
  const input = step.input as { path?: unknown } | undefined;
  const output = step.output as { accepted?: unknown; rejected?: unknown; error?: unknown } | undefined;
  const file = typeof input?.path === 'string' && ctx.snapshot.file(input.path) ? input.path : undefined;
  const detail = Array.isArray(output?.accepted) && Array.isArray(output?.rejected)
    ? '+' + output.accepted.length + ' / −' + output.rejected.length
    : output?.error ? 'error' : undefined;
  return { at, round, type, name, ms, status, file, detail };
}

async function runAgent(
  ai: AiRuntime, model: Model, timeoutMs: number, ctx: InferenceContext,
  agent: 'architect' | 'flow-tracer' | 'translator', input: string,
): Promise<ReportRun> {
  const start = Date.now();
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([ctx.signal, deadline]);
  const run: ReportRun = { agent, ...model, ended: 'completed', durationMs: 0, modelCalls: 0, skillCalls: 0, steps: [] };
  try {
    const result = await ai.orchestrator.run(agent, input, {
      userId: runContextFor(ctx.report.id), signal,
      onStep(step) {
        if (step.type === 'plan') run.modelCalls++;
        if (step.type === 'skill' || step.type === 'tool') run.skillCalls++;
        if (step.status === 'limited') run.ended = 'max-iterations';
        run.steps.push(summarize(step, ctx));
        ctx.activity({ agent, round: step.round, skill: step.name });
      },
    });
    run.runId = result.runId;
  } catch {
    ctx.signal.throwIfAborted();
    run.ended = deadline.aborted ? 'timeout' : 'error';
    // 上游错误可能带 HTTP 头或输入片段，不传入业务报告。
    if (run.ended === 'error') run.error = 'Check the model endpoint, credentials and tool support.';
  }
  run.durationMs = Date.now() - start;
  ctx.report.runs.push(run);
  return run;
}

function explainableTexts(report: RepoReport): TranslationSource[] {
  const labels = new Map<string, string>();
  for (const graph of report.graphs) {
    if (graph.kind === 'dependencies') continue;
    for (const node of graph.nodes) if (node.claimId) labels.set(node.claimId, node.label.replace(/^\d+\.\s*/, ''));
    for (const edge of graph.edges) if (edge.label) labels.set(edge.claimId, edge.label);
  }
  for (const flow of report.sections.flows.data?.flows ?? []) labels.set(flow.claimId, flow.title);
  return report.claims.filter(c => c.source === 'inferred').map(c => ({ id: c.id, label: labels.get(c.id), text: c.text }));
}

export function createInference(ai: AiRuntime, model: Model, timeoutMs: number): Inference {
  return async (ctx) => {
    await ai.ready;
    const { report, analysis, snapshot, stage, checkpoint, signal } = ctx;
    const language = report.language;
    const messages = messagesFor(language);
    const session = openSession({ analysisId: report.id, language, snapshot, facts: buildStaticFacts(analysis, snapshot) });
    const run = (agent: Parameters<typeof runAgent>[4], input: string) => runAgent(ai, model, timeoutMs, ctx, agent, input);
    try {
      await stage('architecture');
      const architect = await run('architect', messages.architectTask());
      const arch = assembleArchitecture(session.submissionsOf('architect'));
      const architecture = report.sections.architecture;
      report.rejected.push(...arch.rejected);
      architecture.data = { graphId: arch.graph.id, components: arch.components, relations: arch.relations, run: info(architect), submissions: arch.stats };
      if (arch.components) {
        architecture.status = 'ready';
        architecture.claimIds = arch.claims.map(c => c.id);
        architecture.graphIds = [arch.graph.id];
        report.graphs.push(arch.graph);
        report.claims.push(...arch.claims);
      } else withhold(report, 'architecture', m => m.agentProducedNothing(architect.ended, arch.rejected.length, architect.error), true);
      report.snippets = await buildSnippets(report.claims, snapshot);
      await checkpoint();

      await stage('flows');
      const tracer = await run('flow-tracer', messages.flowTracerTask());
      const flows = assembleFlows(session.submissionsOf('flow-tracer'));
      const section = report.sections.flows;
      report.rejected.push(...flows.rejected);
      section.data = { flows: flows.flows, incomplete: flows.incomplete, run: info(tracer), submissions: flows.stats };
      if (flows.flows.length) {
        section.status = 'ready';
        section.claimIds = flows.claims.map(c => c.id);
        section.graphIds = flows.graphs.map(g => g.id);
        report.claims.push(...flows.claims);
        report.graphs.push(...flows.graphs);
      } else if (tracer.ended === 'completed' && !flows.stats.submitted) {
        withhold(report, 'flows', m => m.noEntryPoint());
      } else {
        withhold(report, 'flows', m => flows.incomplete ? m.noCompleteFlow(flows.incomplete, flows.rejected.length)
          : m.agentProducedNothing(tracer.ended, flows.rejected.length, tracer.error), true);
      }
      report.snippets = await buildSnippets(report.claims, snapshot);
      const target = other(language);
      const translation = report.translations![target]!;
      const texts = explainableTexts(report);
      translation.untranslated = texts.length;
      await checkpoint();
      signal.throwIfAborted();
      if (!texts.length) return;
      await stage('translate');
      const job = session.translation = new TranslationJob(target, texts);
      translation.run = info(await run('translator', translationTask(job)));
      for (const [id, item] of job.results()) {
        translation.claims[id] = item.text;
        if (item.label) translation.labels[id] = item.label;
      }
      translation.untranslated = job.remaining();
    } finally {
      closeSession(report.id);
    }
  };
}

function info({ steps: _steps, ...rest }: ReportRun) { return rest; }
