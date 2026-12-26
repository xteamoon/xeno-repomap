<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, ChevronRight, FileCode2, Files, GitFork, Network, ScanText, ShieldCheck, Split, Terminal } from '@lucide/vue';
import { count, graph, openClaim, primary, report, size, tr, url } from './state.ts';
import NetworkMap from './NetworkMap.vue';
import LanguageBar from './LanguageBar.vue';

const emit = defineEmits<{ select: [id: string] }>();
const totals = computed(() => report.value.sections.structure.data?.totals);
const stack = computed(() => report.value.sections.stack.data?.items.filter(item => item.scope === 'primary') || []);
const metrics = computed(() => [
  { key: 'structure', icon: Files, name: tr('文件总数','Files'), n: totals.value?.files, note: size(report.value.snapshot.textBytes) },
  { key: 'stack', icon: ScanText, name: tr('文本行数','Text lines'), n: totals.value?.lines, note: count(report.value.snapshot.textFiles) + tr(' 个文本文件',' text files') },
  { key: 'dependencies', icon: GitFork, name: tr('文件依赖','File links'), n: graph.value.edges.length, note: count(report.value.sections.dependencies.data?.files) + tr(' 个解析文件',' parsed files') },
  { key: 'trace', icon: ShieldCheck, name: tr('有据可查的结论','Cited claims'), n: report.value.claims.length, note: report.value.stats.claims.inferred + tr(' 条 AI 推断',' AI claims') },
] as const);
</script>
<template>
  <div class="heading">
    <div class="row">
      <h1>{{ report.repo.name }}</h1>
      <span class="badge">{{ report.repo.source === 'local' ? tr('本地仓库','Local') : 'GitHub' }}</span>
    </div>
    <p>{{ tr('仓库概览','Overview') }}<span>·</span>{{ tr('内容摘要','Digest') }} <code :title="report.repo.contentDigest">{{ report.repo.contentDigest.slice(0,12) }}</code></p>
  </div>
  <div class="metrics panel">
    <a v-for="item in metrics" :key="item.key" :href="url(item.key)">
      <div class="row"><component :is="item.icon" />{{ item.name }}</div>
      <strong>{{ count(item.n) }}</strong>
      <small>{{ item.note }}</small>
    </a>
  </div>
  <div class="overview-grid">
    <section class="panel map-panel">
      <div class="panel-heading row">
        <h2>{{ tr('依赖地图','Dependency map') }}</h2><div class="spacer"></div>
        <a class="link" :href="url('dependencies')">{{ tr('全部依赖','All links') }} <ArrowRight /></a>
      </div>
      <NetworkMap v-if="graph.nodes.length" compact @select="emit('select',$event)" @expand="emit('select','')"/>
      <div v-else class="empty"><Network />{{ tr('没有可视化的文件依赖','No file links available') }}</div>
    </section>
    <section class="panel summary-stack">
      <div class="panel-heading row"><h2>{{ tr('主要语言','Languages') }}</h2><div class="spacer"></div><a class="link" :href="url('stack')">{{ tr('详情','Details') }}<ChevronRight /></a></div>
      <div class="pad">
        <LanguageBar :languages="primary" compact />
        <p class="small subtle">{{ tr('按主工程源码行数计算','By lines of primary source') }}</p>
        <hr />
        <h3>{{ tr('核心技术','Core technologies') }}</h3>
        <div class="tags">
          <button v-for="item in stack.slice(0,8)" :key="item.id" @click="openClaim(item.claimId)">{{ item.name }}</button>
          <a v-if="stack.length > 8" class="link" :href="url('stack')">+{{ stack.length - 8 }}</a>
          <span v-if="!stack.length" class="muted">{{ tr('未检测到配置','No stack declarations') }}</span>
        </div>
      </div>
    </section>
  </div>
  <div class="shortcuts">
    <a class="panel row" :href="url('flows')"><Split /><div class="min"><strong>{{ tr('业务流程','Flows') }}</strong><p>{{ report.routes.length }} {{ tr('条 HTTP 路由','HTTP routes') }}</p></div><ChevronRight /></a>
    <a class="panel row" :href="url('setup')"><Terminal /><div class="min"><strong>{{ tr('启动指南','Setup guide') }}</strong><p>{{ report.sections.setup.data?.steps.length ?? 0 }} {{ tr('个步骤','steps') }}</p></div><ChevronRight /></a>
    <a class="panel row" :href="url('structure')"><FileCode2 /><div class="min"><strong>{{ tr('目录结构','Files') }}</strong><p>{{ count(totals?.directories) }} {{ tr('个目录','directories') }}</p></div><ChevronRight /></a>
  </div>
</template>
