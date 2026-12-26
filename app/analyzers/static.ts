import { buildSnippets } from '../evidence/snippets.ts';
import type {
  Claim,
  DependenciesData,
  Graph,
  RejectedClaim,
  ReportLanguage,
  ReportSection,
  ReportSections,
  Snippet,
  StackData,
  StructureData,
} from '../evidence/types.ts';
import { pruneGraph, validateClaims } from '../evidence/validator.ts';
import type { SnapshotReader } from '../repo/snapshot-reader.ts';
import { analyzeDependencies } from './deps/index.ts';
import { analyzeStack } from './stack/index.ts';
import { analyzeTree } from './tree/index.ts';
import type { AnalyzerOutput, PackageUse } from './types.ts';

/**
 * The part of a report that is produced without a model: technology stack,
 * directory tree and module dependency graph.
 *
 * The analyzers' claims go through the same validator as a model's would.
 * Nothing here depends on the time, the machine or the analysis id, so the
 * same snapshot always gives the same result, byte for byte.
 */
export interface StaticAnalysis {
  sections: Pick<ReportSections, 'stack' | 'structure' | 'dependencies'>;
  claims: Claim[];
  rejected: RejectedClaim[];
  graphs: Graph[];
  snippets: Snippet[];
}

function toSection<TData>(
  output: AnalyzerOutput<TData>,
  accepted: ReadonlySet<string>,
  graphs: Graph[],
): ReportSection<TData> {
  const section: ReportSection<TData> = {
    status: output.status,
    claimIds: output.claims.map((claim) => claim.id).filter((id) => accepted.has(id)),
    graphIds: graphs.map((graph) => graph.id),
  };
  if (output.reason !== undefined) {
    section.reason = output.reason;
  }
  if (output.data !== undefined) {
    section.data = output.data;
  }
  return section;
}

export async function runStaticAnalysis(
  snapshot: SnapshotReader,
  language: ReportLanguage,
  translations?: Record<string, string>,
): Promise<StaticAnalysis> {
  const input = { snapshot, language };
  const packageUses: PackageUse[] = [];
  const dependencies = await analyzeDependencies(input, translations, packageUses);
  const stack = await analyzeStack(input, packageUses);
  const structure = analyzeTree(input);
  if (translations) {
    const alternate = await analyzeStack({ snapshot, language: language === 'zh' ? 'en' : 'zh' }, packageUses);
    for (const claim of alternate.claims) translations[claim.id] = claim.text;
  }

  const { accepted, rejected } = await validateClaims(
    [...stack.claims, ...structure.claims, ...dependencies.claims],
    snapshot,
    { allowedSources: ['static'] },
  );
  const acceptedIds = new Set(accepted.map((claim) => claim.id));

  // An item whose claim did not pass is not shown.
  if (stack.data) {
    stack.data.items = stack.data.items.filter((item) => acceptedIds.has(item.claimId));
  }
  const graphs = dependencies.graphs.map((graph) => pruneGraph(graph, acceptedIds, snapshot).graph);

  return {
    sections: {
      stack: toSection<StackData>(stack, acceptedIds, []),
      structure: toSection<StructureData>(structure, acceptedIds, []),
      dependencies: toSection<DependenciesData>(dependencies, acceptedIds, graphs),
    },
    claims: accepted,
    rejected,
    graphs,
    snippets: await buildSnippets(accepted, snapshot),
  };
}
