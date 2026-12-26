<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowLeft, Boxes, CircleDashed, FileCheck2, FolderTree, GitBranch, GitCommitHorizontal, Layers,
  LayoutDashboard, Network, Route, ScrollText, Terminal, Waypoints } from '@lucide/vue';
import { archive, date, report, tab, tabs, translation, tr, url, type Tab } from './state.ts';
import Overview from './Overview.vue';
import Stack from './Stack.vue';
import Structure from './Structure.vue';
import Dependencies from './Dependencies.vue';
import Relationships from './Relationships.vue';
import Trace from './Trace.vue';
import Setup from './Setup.vue';

const names = computed(() => ({
  overview: tr('仓库概览','Overview'), stack: tr('技术栈','Tech stack'), structure: tr('目录结构','Files'),
  architecture: tr('系统架构','Architecture'), dependencies: tr('模块依赖','Dependencies'), flows: tr('业务流程','Flows'),
  setup: tr('启动指南','Setup guide'), trace: tr('执行记录','Activity'),
}));
const icons = { overview: LayoutDashboard, stack: Layers, structure: FolderTree, architecture: Boxes,
  dependencies: Network, flows: Route, setup: Terminal, trace: ScrollText };
const selected = ref('');
function deps(id: string) {
  selected.value = id;
  location.hash = url('dependencies');
}
watch(tab, (value: Tab) => {
  if (value !== 'dependencies') selected.value = '';
  document.querySelector('.side nav a[href$="/' + value + '"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}, { flush: 'post' });
const repo = computed(() => report.value.repo);
</script>

<template>
  <div class="workspace">
    <aside class="side">
      <div class="side-header">
        <a v-if="!archive" class="back" href="#/"><ArrowLeft />{{ tr('所有仓库','All repositories') }}</a>
        <div class="row"><div class="tile"><Waypoints /></div><strong class="ellipsis" :title="repo.name">{{ repo.name }}</strong></div>
        <div class="revision row small muted">
          <template v-if="report.snapshot.branch"><GitBranch /><span class="ellipsis">{{ report.snapshot.branch }}</span></template>
          <GitCommitHorizontal /><code>{{ (repo.commit || repo.contentDigest).slice(0,7) }}</code>
        </div>
      </div>
      <nav :aria-label="tr('报告导航','Report sections')">
        <a v-for="key in tabs" :key="key" :href="url(key)" :class="{ active: tab === key }" :aria-current="tab === key ? 'page' : undefined">
          <component :is="icons[key]" /> {{ names[key] }}
          <span v-if="key === 'flows' && report.routes.length" class="small">{{ report.routes.length }}</span>
          <span v-if="key === 'trace' && report.rejected.length" class="small amber">{{ report.rejected.length }}</span>
        </a>
      </nav>
      <div class="snapshot-note">
        <div class="row"><FileCheck2 />{{ report.runs.length ? tr('含 AI 推断','Includes AI') : tr('静态分析','Static analysis') }}</div>
        <div class="row amber" v-if="repo.dirty"><CircleDashed />{{ tr('含未提交更改','With local changes') }}</div>
        <time>{{ date(report.createdAt) }}</time>
      </div>
    </aside>
    <main class="reader" :data-tab="tab">
      <div v-if="tab !== 'overview'" class="heading">
        <h1>{{ names[tab] }}</h1>
        <p class="muted">{{ repo.name }} · {{ (repo.commit || repo.contentDigest).slice(0,7) }}</p>
      </div>
      <div class="notice" v-if="translation?.untranslated">{{ translation.untranslated }} {{ tr('条推断保留原文。','AI statements shown in the original language.') }}</div>
      <Overview v-if="tab === 'overview'" @select="deps" />
      <Stack v-else-if="tab === 'stack'" />
      <Structure v-else-if="tab === 'structure'" />
      <Dependencies v-else-if="tab === 'dependencies'" :initial="selected" />
      <Relationships v-else-if="tab === 'architecture' || tab === 'flows'" :key="tab" />
      <Setup v-else-if="tab === 'setup'" />
      <Trace v-else />
    </main>
  </div>
</template>
