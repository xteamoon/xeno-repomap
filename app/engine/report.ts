import { draftSetup } from '../analyzers/setup.ts';
import { analyzeStack, languageStats } from '../analyzers/stack/index.ts';
import { isAuxiliaryPath } from '../analyzers/types.ts';
import { runStaticAnalysis } from '../analyzers/static.ts';
import { analyzeRoutes } from '../analyzers/xeno-routes.ts';
import { messagesFor } from '../analyzers/messages.ts';
import { validateClaims } from '../evidence/validator.ts';
import { buildSnippets } from '../evidence/snippets.ts';
import { createReport } from '../evidence/report.ts';
import type { ReportLanguage, ReportTranslation } from '../evidence/types.ts';
import type { SnapshotReader } from '../repo/snapshot-reader.ts';
import type { Job, RepoReport } from '../shared/contracts.ts';

export function other(language: ReportLanguage) { return language === 'zh' ? 'en' : 'zh'; }

export function withhold(report: RepoReport, section: 'architecture' | 'flows' | 'setup',
  reason: (text: ReturnType<typeof messagesFor>) => string, failed = false) {
  const part = report.sections[section];
  part.status = failed ? 'failed' : 'unavailable';
  part.reason = reason(messagesFor(report.language));
  const language = other(report.language);
  const translation = report.translations?.[language];
  if (translation) translation.reasons[section] = reason(messagesFor(language));
}

export async function staticReport(job: Job, snapshot: SnapshotReader) {
  const { manifest: m } = snapshot;
  const language = job.language;
  const alternate = other(language);
  const t: ReportTranslation = { claims: {}, labels: {}, reasons: {}, steps: {}, untranslated: 0 };
  const report: RepoReport = {
    ...createReport({
      id: job.id, createdAt: job.createdAt, language,
      repo: {
        name: m.repoName, commit: m.commit, contentDigest: m.contentDigest, dirty: m.commit ? m.dirty : null,
        source: m.source.kind, ...(m.source.kind === 'github' ? { url: m.source.url } : {}),
      },
    }),
    routes: [], runs: [], translations: { [alternate]: t },
    primaryLanguages: languageStats(m.files.filter(f => !isAuxiliaryPath(f.path) && !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(f.path))),
    snapshot: { branch: m.branch, skipped: m.skipped, textFiles: m.totals.textFiles, textBytes: m.totals.textBytes },
  };
  const analysis = await runStaticAnalysis(snapshot, language, t.claims);
  Object.assign(report.sections, analysis.sections);
  report.graphs = [...analysis.graphs];
  report.claims = [...analysis.claims];
  report.rejected = [...analysis.rejected];
  const stack = await analyzeStack({ snapshot, language: alternate });
  for (const item of stack.claims) t.claims[item.id] = item.text;
  if (!analysis.sections.dependencies.data) {
    t.reasons.dependencies = messagesFor(alternate).noSupportedLanguage('JS, TS, Vue, Python, Go, Java');
  }

  const [routes, setup, altSetup] = await Promise.all([
    analyzeRoutes(snapshot), draftSetup(snapshot, language), draftSetup(snapshot, alternate),
  ]);
  const additional = await validateClaims(
    [...routes.claims, ...(setup?.steps.map(s => s.claim) ?? [])], snapshot,
    { allowedSources: ['static'], existingIds: new Set(report.claims.map(c => c.id)) },
  );
  const ids = new Set(additional.accepted.map(c => c.id));
  report.claims.push(...additional.accepted);
  report.rejected.push(...additional.rejected);
  report.routes = routes.routes.filter(r => [r.entry, ...(r.controller ? [r.controller] : []), ...r.services].every(p => ids.has(p.claimId)));
  if (setup) {
    const { steps, ...info } = setup;
    const acceptedSteps = steps.filter(s => ids.has(s.claim.id))
      .map(({ claim, ...step }) => ({ ...step, claimId: claim.id }));
    report.sections.setup = {
      status: 'ready', graphIds: [], claimIds: acceptedSteps.map(s => s.claimId),
      data: { ...info, steps: acceptedSteps },
    };
    for (const { title, note, id, claim } of altSetup?.steps ?? []) {
      if (!ids.has(claim.id)) continue;
      t.steps[id] = { title, note };
      t.claims[claim.id] = claim.text;
    }
  } else withhold(report, 'setup', msg => msg.setup.unsupported());
  if (!job.ai) {
    withhold(report, 'architecture', msg => msg.noModel());
    withhold(report, 'flows', msg => msg.noModel());
  }
  report.snippets = await buildSnippets(report.claims, snapshot);
  return { report, analysis };
}

export function updateCounts(job: Job, report: RepoReport) {
  const counts = { static: 0, inferred: 0, verified: 0 };
  for (const claim of report.claims) counts[claim.source]++;
  const elapsed = Math.max(0, Date.now() - Date.parse(job.createdAt));
  report.stats = { claims: counts, rejected: report.rejected.length, durationMs: elapsed };
  job.summary = {
    files: report.sections.structure.data?.totals.files ?? 0,
    edges: report.graphs.find(g => g.kind === 'dependencies')?.edges.length ?? 0,
    language: report.primaryLanguages.find(l => l.share > 0)?.name ?? report.sections.stack.data?.languages.find(l => l.share > 0)?.name,
    commit: report.repo.commit ?? undefined,
    claims: report.claims.length, inferred: counts.inferred, rejected: report.rejected.length, elapsed,
  };
}
