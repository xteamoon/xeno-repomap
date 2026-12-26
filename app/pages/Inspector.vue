<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { ArrowUpRight, ChevronLeft, ChevronRight, Copy, FileCode2, ScanLine, X } from '@lucide/vue';
import type { Evidence, Snippet } from '../evidence/types.ts';
import { githubBlobUrl } from '../evidence/github-link.ts';
import { request } from '../shared/client.ts';
import { archive, copy, count, inspection, report, textOf, tr } from './state.ts';

const modal = ref<HTMLDialogElement>();
const insight = computed(() => inspection.value?.claim);
const citations = computed<Evidence[]>(() => insight.value?.evidence ??
  [{ file: inspection.value?.file || '', startLine: inspection.value?.line, endLine: inspection.value?.line }]);
const index = ref(Math.max(0, citations.value.findIndex(e =>
  e.file === inspection.value?.file && e.startLine === inspection.value?.line)));
const evidence = computed(() => citations.value[index.value] ?? citations.value[0]);
const link = computed(() => githubBlobUrl(report.value.repo, evidence.value.file, evidence.value.startLine, evidence.value.endLine));
const page = ref(0);
const full = shallowRef<{file: string; start: number; total: number; lines: string[]}>();
const busy = ref(false);
const error = ref('');
const snippets = computed<Snippet[]>(() => {
  const e = evidence.value;
  const data = full.value;
  if (page.value && data) return [{ file: data.file, startLine: data.start, endLine: data.start + data.lines.length - 1, lines: data.lines }];
  return report.value.snippets.filter(s => s.file === e.file && (!e.startLine || (s.startLine <= e.startLine && s.endLine >= e.startLine)));
});
function highlighted(line: number) {
  const { startLine: a, endLine: b } = evidence.value;
  return a && b && line >= a && line <= b;
}
function viewFull() { page.value = Math.max(1, (evidence.value.startLine || 1) - 8); }
function jump() {
  const target = modal.value?.querySelector('.highlight');
  if (target) target.scrollIntoView({ block: 'center' });
  else if (modal.value) modal.value.scrollTop = 0;
}
watch(evidence, () => {
  page.value = 0;
  error.value = '';
  if (!archive && !insight.value) viewFull();
}, { immediate: true });
watch([page, evidence], async ([start, e], _, cleanup) => {
  full.value = undefined;
  busy.value = false;
  error.value = '';
  if (!start || archive) { await nextTick(); jump(); return; }
  const controller = new AbortController();
  cleanup(() => controller.abort());
  busy.value = true;
  try {
    const query = new URLSearchParams({path: e.file, start: String(start)});
    const data = await request<NonNullable<typeof full.value>>('/jobs/' + report.value.id + '/file?' + query, { signal: controller.signal });
    if (!controller.signal.aborted) full.value = data;
  } catch (err) {
    if (!controller.signal.aborted) error.value = (err as Error).message;
  } finally {
    if (!controller.signal.aborted) { busy.value = false; await nextTick(); jump(); }
  }
}, { immediate: true });
onMounted(() => { modal.value?.showModal(); jump(); });
</script>

<template>
  <dialog ref="modal" class="drawer" aria-labelledby="source-title" @close="inspection = undefined" @click.self="modal?.close()">
    <div class="drawer-inner">
      <div class="row drawer-header">
        <ScanLine class="teal"/><h2 id="source-title">{{ insight ? tr('源码依据','Evidence') : tr('查看源码','Source') }}</h2>
        <div class="spacer"></div><button class="plain" autofocus :aria-label="tr('关闭','Close')" @click="modal?.close()"><X /></button>
      </div>
      <div class="pad">
        <template v-if="insight">
          <div class="row small"><span :class="['badge', insight.source]">{{ insight.source === 'static' ? tr('静态分析','Static') : tr('AI 推断','AI inference') }}</span>
            <code class="muted break">{{ insight.id }}</code></div>
          <h3 class="claim-text break">{{ textOf(insight) }}</h3>
          <p v-if="insight.runId" class="small muted break">Run · {{ insight.runId }}</p>
          <p v-if="insight.source === 'inferred'" class="small amber">{{ tr('引文已匹配，结论仍需人工判断。','The quote matches. Review the interpretation yourself.') }}</p>
        </template>
        <div v-if="citations.length > 1" class="evidence-tabs">
          <button v-for="(e,i) in citations" :class="{ chosen: index === i }" :key="i" @click="index = i">
            {{ e.file }}{{ e.startLine ? ':' + e.startLine : '' }}
          </button>
        </div>
        <div class="source-title row">
          <FileCode2 /><code class="break">{{ evidence.file }}{{ evidence.startLine ? ':' + evidence.startLine : '' }}{{ evidence.endLine && evidence.startLine !== evidence.endLine ? '–' + evidence.endLine : '' }}</code>
          <div class="spacer"></div>
          <a v-if="link" :href="link" target="_blank" rel="noopener noreferrer" class="link">GitHub <ArrowUpRight/></a>
          <button class="plain" :title="tr('复制路径','Copy path')" @click="copy(evidence.file)"><Copy /></button>
        </div>
        <div v-if="busy" class="empty">{{ tr('加载文件…','Loading…') }}</div>
        <div v-else-if="error" class="notice warn">{{ error }}</div>
        <div v-else-if="!snippets.length" class="inline-note">
          {{ insight && !evidence.startLine ? tr('依据是该文件在快照中存在。','The evidence is the presence of this file.') : tr('未保存此处的源码片段。','No excerpt for this location.') }}
        </div>
        <template v-else>
          <div class="source-block" v-for="s in snippets" :key="s.startLine" tabindex="0">
            <div class="code-grid">
              <div v-for="(line,i) in s.lines" :key="i" :class="{ highlight: highlighted(s.startLine + i) }">
                <span>{{ s.startLine + i }}</span><code>{{ line || ' ' }}</code>
              </div>
            </div>
          </div>
        </template>
        <div v-if="!archive" class="row wrap pager">
          <button v-if="page === 0" class="button" @click="viewFull">{{ tr('查看快照文件','Open snapshot file') }}</button>
          <button v-else-if="insight" class="link" @click="page = 0">{{ tr('回到引文','Back to citation') }}</button>
          <div class="spacer"></div>
          <template v-if="page && full">
            <span class="muted small">{{ count(full.start) }}–{{ count(full.start + full.lines.length - 1) }} / {{ count(full.total) }}</span>
            <button class="icon-button" :disabled="page <= 1" @click="page = Math.max(1, page - 200)" :title="tr('上一页','Previous')"><ChevronLeft/></button>
            <button class="icon-button" :disabled="page + 200 > full.total" @click="page += 200" :title="tr('下一页','Next')"><ChevronRight/></button>
          </template>
        </div>
        <p class="muted small">{{ tr('按分析时的快照显示，超长行会截断。','Snapshot at analysis time. Very long lines are truncated.') }}
          <template v-if="archive">{{ tr('分享副本中部分凭据已用 [redacted] 遮盖。','Some credentials may be masked as [redacted] in shared copies.') }}</template>
        </p>
      </div>
    </div>
  </dialog>
</template>
