<script setup lang="ts">
import { computed, ref } from 'vue';
import { ScanLine, Search } from '@lucide/vue';
import { count, elapsed, openClaim, openFile, report, size, textOf, tr } from './state.ts';

const q = ref('');
const category = ref('all');
const limit = ref(70);
const claims = computed(() => report.value.claims.filter(c => {
  if (category.value !== 'all' && c.source !== category.value) return false;
  return !q.value || [c.id, textOf(c),...c.evidence.map(e => e.file)].join(' ').toLowerCase().includes(q.value.toLowerCase());
}));
const corrected = computed(() => (report.value.sections.architecture.data?.submissions.corrected || 0) + (report.value.sections.flows.data?.submissions.corrected || 0));
const skipped = computed(() => report.value.snapshot.skipped);
</script>
<template>
  <section class="panel pad">
    <div class="row"><h2>{{ tr('分析摘要','Analysis summary') }}</h2><div class="spacer"></div><strong>{{ elapsed(report.stats.durationMs) }}</strong></div>
    <div class="tags block-note">
      <span>{{ tr('静态','Static') }} {{ count(report.stats.claims.static) }}</span>
      <span>AI {{ count(report.stats.claims.inferred) }}</span>
      <span>{{ tr('已修正','Corrected') }} {{ corrected }}</span><span>{{ tr('未通过','Rejected') }} {{ report.rejected.length }}</span>
    </div>
    <p class="muted small">{{ count(report.snapshot.textFiles) }} {{ tr('个文本文件','text files') }} · {{ size(report.snapshot.textBytes) }}</p>
    <p class="muted small">{{ tr('已跳过','Skipped') }} · {{ tr('敏感路径','Sensitive paths') }} {{ skipped.sensitive }} · {{ tr('符号链接','Symlinks') }} {{ skipped.symlinks }} · {{ tr('其他','Other') }} {{ skipped.other }}</p>
    <p class="small muted break">{{ tr('内容摘要','Digest') }} · <code>{{ report.repo.contentDigest }}</code></p>
  </section>
  <section class="panel section">
    <div class="panel-heading row"><h2>{{ tr('Agent 步骤回放','Agent timeline') }}</h2><span class="badge">{{ report.runs.length }}</span></div>
    <div class="inline-note" v-if="!report.runs.length">{{ tr('本次没有已记录的模型调用。','No recorded model runs.') }}</div>
    <details class="fold" v-for="(run,i) in report.runs" :key="i">
      <summary>{{ run.agent }} · {{ run.ended }} · {{ elapsed(run.durationMs) }}</summary>
      <div class="inline-note break">{{ run.model }} · {{ run.endpoint }} · {{ run.modelCalls }} {{ tr('轮模型调用','model calls') }} · {{ run.skillCalls }} {{ tr('次工具调用','tool calls') }}
        <p v-if="run.runId">Run · {{ run.runId }}</p><p v-if="run.error" class="amber">{{ run.error }}</p>
      </div>
      <div class="row wrap list-item" v-for="(step,index) in run.steps" :key="index">
        <span class="ordinal">{{ step.round }}</span>
        <code class="break">{{ step.type }} · {{ step.name }}</code>
        <button class="link break" v-if="step.file" @click="openFile(step.file)">{{ step.file }}</button>
        <div class="spacer"></div><span class="teal">{{ step.detail }}</span><span class="muted small">{{ step.status }} {{ elapsed(step.ms) }}</span>
      </div>
    </details>
  </section>
  <section class="panel section" v-if="report.rejected.length">
    <h2 class="panel-heading">{{ tr('未通过的引用','Rejected submissions') }}</h2>
    <div class="list-item break" v-for="(r,i) in report.rejected" :key="i">
      <strong>{{ r.section }} · {{ r.id }}</strong>
      <p v-for="(problem,j) in r.reasons" :key="j"><code class="amber">{{ problem.code }}</code> {{ problem.message }}</p>
    </div>
  </section>
  <section class="panel section">
    <div class="row panel-heading wrap">
      <h2>{{ tr('结论与证据','Claims and evidence') }} · {{ count(claims.length) }}</h2><div class="spacer"></div>
      <select v-model="category" :aria-label="tr('来源','Source')" @change="limit=70">
        <option value="all">{{ tr('全部','All') }}</option><option value="static">{{ tr('静态','Static') }}</option><option value="inferred">AI</option>
      </select>
      <label class="search"><Search /><input v-model="q" @input="limit=70" :placeholder="tr('搜索结论或路径','Find a claim or file')" :aria-label="tr('搜索结论或路径','Find a claim or file')"/></label>
    </div>
    <button class="row list-item" v-for="c in claims.slice(0,limit)" :key="c.id" @click="openClaim(c.id)">
      <span :class="['badge',c.source]">{{ c.source === 'static' ? tr('静态','Static') : 'AI' }}</span><span class="break">{{ textOf(c) }}</span>
      <div class="spacer"></div><ScanLine/>
    </button>
    <button class="more" v-if="claims.length > limit" @click="limit += 70">{{ tr('加载更多','Load more') }}</button>
    <div class="empty" v-if="!claims.length">{{ tr('没有匹配的结论','No matching claims') }}</div>
  </section>
</template>
