<script setup lang="ts">
import { computed } from 'vue';
import { maskText } from '../shared/sharing.ts';
import { claims, count, date, fileOf, graph, primary, reason, report, textOf, tr, translation } from './state.ts';

const data = computed(() => report.value.sections);
function cite(id: string) {
  return claims.value.get(id)?.evidence.map(e => e.file + (e.startLine ? ':' + e.startLine : '')).join(', ');
}
</script>
<template>
  <article class="print-only">
    <div>Xeno RepoMap · {{ date(report.createdAt) }}</div>
    <h1>{{ report.repo.name }}</h1>
    <p>{{ report.snapshot.branch }} {{ report.repo.commit }} · {{ report.repo.source }} {{ report.repo.dirty ? tr('含本地更改','with local changes') : '' }}</p>
    <p>{{ tr('内容摘要','Digest') }} · {{ report.repo.contentDigest }}</p>
    <p>{{ count(data.structure.data?.totals.files) }} {{ tr('个文件','files') }} · {{ count(data.structure.data?.totals.lines) }} {{ tr('行文本','lines') }} · {{ count(report.claims.length) }} {{ tr('条带引用的结论','cited claims') }} · {{ report.rejected.length }} {{ tr('条未通过','rejected') }}</p>
    <h2>01 · {{ tr('技术栈','Technologies') }}</h2>
    <p>{{ primary.map(l => l.name + ' ' + (l.share * 100).toFixed(1) + '%').join(' · ') }}</p>
    <p v-for="i in data.stack.data?.items" :key="i.id"><b>{{ i.name }}</b> {{ i.version }} · {{ i.scope }} · {{ cite(i.claimId) }}</p>
    <h2>02 · {{ tr('根目录','Top-level structure') }}</h2>
    <p>{{ data.structure.data?.root.children?.slice(0,60).map(c=>c.name + (c.type === 'directory' ? '/' : '')).join(' · ') }}</p>
    <h2>03 · {{ tr('系统架构','Architecture') }}</h2>
    <p v-if="reason('architecture')">{{ reason('architecture') }}</p>
    <p v-for="id in data.architecture.claimIds" :key="id">AI · {{ maskText(textOf(claims.get(id)!)) }} · {{ cite(id) }}</p>
    <h2>04 · {{ tr('模块依赖','Dependencies') }}</h2>
    <p>{{ count(graph.edges.length) }} {{ tr('对文件依赖，以下最多列出前 20 对。','file links. First 20 shown.') }}</p>
    <p v-for="e in graph.edges.slice(0,20)" :key="e.id">{{ fileOf(e.from) }} → {{ fileOf(e.to) }} · {{ cite(e.claimId) }}</p>
    <h2>05 · {{ tr('业务流程和 HTTP 路由','Flows and HTTP routes') }}</h2>
    <p v-if="reason('flows')">{{ reason('flows') }}</p>
    <p v-for="id in data.flows.claimIds" :key="id">AI · {{ maskText(textOf(claims.get(id)!)) }} · {{ cite(id) }}</p>
    <p v-for="r in report.routes.slice(0,100)" :key="r.entry.claimId"><b>{{ r.entry.name }}</b> · {{ cite(r.entry.claimId) }} {{ r.controller ? ' → ' + cite(r.controller.claimId) : '' }} {{ r.services.length ? ' → ' + r.services.map(s=>cite(s.claimId)).join(', ') : '' }}</p>
    <p v-if="report.routes.length > 100">{{ tr('仅展示前 100 条。','First 100 routes shown.') }}</p>
    <h2>06 · {{ tr('启动指南','Setup') }}</h2>
    <p v-if="reason('setup')">{{ reason('setup') }}</p>
    <p v-for="s in data.setup.data?.steps" :key="s.id">{{ translation?.steps[s.id]?.title ?? s.title }} · <b>{{ maskText(s.command) }}</b> · {{ cite(s.claimId) }}</p>
    <p>{{ tr('静态关系与推断请对照源码确认。完整引用、筛选与图表请查看交互式 HTML。','Review static links and inferences in source. See the interactive HTML for full evidence, filters and graphs.') }}</p>
  </article>
</template>
