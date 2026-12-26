import { computed, ref, shallowRef, watchEffect } from 'vue';
import type { Claim, Graph, ReportLanguage, SectionKey } from '../evidence/types.ts';
import type { RepoReport } from '../shared/contracts.ts';

const embedded = document.getElementById('repomap-report');
export const archive = embedded ? JSON.parse(embedded.textContent!) as RepoReport : undefined;
export const current = shallowRef<RepoReport | undefined>(archive);
// 仅在有报告的子树中使用。
export const report = computed(() => current.value!);
function language(): ReportLanguage {
  try { if (!archive && localStorage.getItem('repomap-lang') === 'en') return 'en'; } catch { /* 隐私模式 */ }
  return archive?.language ?? 'zh';
}
export const lang = ref<ReportLanguage>(language());
export function tr(zh: string, en: string) { return lang.value === 'zh' ? zh : en; }
export function toggleLanguage() {
  lang.value = tr('en', 'zh') as ReportLanguage;
  try { if (!archive) localStorage.setItem('repomap-lang', lang.value); } catch { /* 仅本页切换 */ }
}
watchEffect(() => {
  document.documentElement.lang = tr('zh-CN', 'en');
  document.title = (current.value ? current.value.repo.name + ' · ' : '') + 'Xeno RepoMap';
});

export const tabs = ['overview', 'stack', 'structure', 'architecture', 'dependencies', 'flows', 'setup', 'trace'] as const;
export type Tab = typeof tabs[number];
export const tab = ref<Tab>('overview');
export function url(name: Tab, id = report.value.id) {
  return '#/report/' + id + '/' + name;
}
export const translation = computed(() => current.value?.translations?.[lang.value]);
export const claims = computed(() => new Map(report.value.claims.map(c => [c.id, c])));
export const textOf = (c: Claim) => translation.value?.claims[c.id] || c.text;
export const labelOf = (claimId: string | undefined, label: string) =>
  (claimId && translation.value?.labels[claimId]) || label;
export const reason = (k: SectionKey) => translation.value?.reasons[k] ?? report.value.sections[k].reason;
export const graph = computed<Graph>(() => report.value.graphs.find(g => g.kind === 'dependencies')
  ?? { id: 'empty', kind: 'dependencies', nodes: [], edges: [] });
export const nodes = computed(() => new Map(graph.value.nodes.map(n => [n.id, n])));
export const fileOf = (id: string) => nodes.value.get(id)?.path || id;
export const count = (n?: number) => n === undefined ? '—' : n.toLocaleString('en-US');
export function size(n: number) {
  return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
}
export const elapsed = (ms?: number) => ms == null ? '—' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s';
export const date = (stamp: string) => new Date(stamp).toLocaleString(tr('zh-CN', 'en-GB'), {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export const palette = ['#088d84','#6672cd','#d89035','#5484c4','#bd6291','#569446','#925bc7','#65839b'];
const colors: Record<string, string> = {
  TypeScript: '#3178ce', Vue: '#2db58b', JavaScript: '#ebb632', HTML: '#f0784d', CSS: '#8961c9',
  Java: '#ca6a35', Python: '#366d9e', Go: '#13a3bc', Less: '#647991', SCSS: '#c6538c',
};
export const color = (name?: string) => name ? colors[name] ?? '#92a1b5' : '#a2acb9';
export const primary = computed(() => report.value.primaryLanguages.filter(l => l.share > 0));

export interface Inspection { claim?: Claim; file?: string; line?: number }
export const inspection = shallowRef<Inspection>();
export function openClaim(id: string, location?: { file: string; line: number }) {
  const claim = claims.value.get(id);
  if (claim) inspection.value = { claim, ...location };
}
export function openFile(file: string, line?: number) { inspection.value = { file, line }; }
export const toast = ref('');
let timer: number;
export function notify(message: string) {
  toast.value = message;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { toast.value = ''; }, 2600);
}
export async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    notify(tr('已复制到剪贴板', 'Copied to clipboard'));
  } catch { window.prompt(tr('请手动复制', 'Copy this text'), value); }
}
export function download(filename: string, blob: Blob) {
  const a = document.createElement('a');
  a.download = filename.replace(/[/\\:*?"<>|]/g, '_');
  a.href = URL.createObjectURL(blob);
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}
