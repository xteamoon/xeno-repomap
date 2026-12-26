<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowRight, ChevronRight, ScanLine, Search, Sparkles, X } from '@lucide/vue';
import type { GraphEdge } from '../evidence/types.ts';
import { aggregate } from './mapTools.ts';
import { claims, count, fileOf, graph, labelOf, openClaim, reason, report, tab, textOf, tr } from './state.ts';
import Diagram from './Diagram.vue';

const arch = computed(() => tab.value === 'architecture');
const key = computed(() => arch.value ? 'architecture' : 'flows');
const groups = computed(() => aggregate(graph.value));
const q = ref('');
const selected = ref(0);
const routes = computed(() => report.value.routes.filter(r =>
  [r.method,r.path,r.controller?.name,...r.services.map(s => s.name)].join(' ').toLowerCase().includes(q.value.trim().toLowerCase())));
const route = computed(() => routes.value[selected.value] ?? routes.value[0]);
const points = computed(() => {
  const r = route.value;
  if (!r) return [];
  return [{ title: 'Router', p: r.entry }, ...(r.controller ? [{title:'Controller',p:r.controller}] : []), ...r.services.map(p => ({ title: 'Service',p }))];
});
const relation = ref<{ name?: string; pair?: GraphEdge }>();
const limit = ref(40);
const bundles = computed(() => {
  const { name, pair } = relation.value ?? {};
  return groups.value.groups.filter(b => (!name || b.from === name || b.to === name) &&
    (!pair || pair.from === b.from && pair.to === b.to) &&
    (b.from + ' ' + b.to).toLowerCase().includes(q.value.toLowerCase()));
});
function filter(value?: typeof relation.value) {
  q.value = '';
  relation.value = value;
  limit.value = 40;
}
const section = computed(() => report.value.sections[key.value]);
const diagrams = computed(() => report.value.graphs.filter(g => section.value.graphIds.includes(g.id)));
const flowInfo = (id: string) => report.value.sections.flows.data?.flows.find(f => f.graphId === id);
const inferences = computed(() => section.value.claimIds.flatMap(id => claims.value.get(id) || []));
</script>
<template>
  <template v-if="diagrams.length">
    <article v-for="d in diagrams" :key="d.id" class="panel section">
      <div class="panel-heading row wrap">
        <h2 v-if="arch">{{ tr('组件关系','Components') }}</h2>
        <button class="link" v-else-if="flowInfo(d.id)" @click="openClaim(flowInfo(d.id)!.claimId)">{{ labelOf(flowInfo(d.id)!.claimId, d.title || d.id) }}<ScanLine /></button>
        <div class="spacer"></div>
        <span class="badge inferred"><Sparkles />{{ tr('AI 推断','AI inference') }}</span>
      </div>
      <p v-if="flowInfo(d.id)?.gaps" class="inline-note amber">{{ tr('有步骤未通过引用检查，保留断点。','Unverified steps were omitted. Gaps are shown without arrows.') }}</p>
      <Diagram :graph="d" />
    </article>
    <details class="panel section fold">
      <summary>{{ tr('已核对引文的推断','Inferences with matching quotes') }} · {{ inferences.length }}</summary>
      <button class="list-item row" v-for="c in inferences" :key="c.id" @click="openClaim(c.id)"><span class="break">{{ textOf(c) }}</span><div class="spacer"></div><ScanLine /></button>
    </details>
  </template>
  <p class="inline-note stand-alone" v-else-if="reason(key)">{{ tr('AI 推断','AI inference') }} · {{ reason(key) }}</p>

  <template v-if="arch">
    <section class="panel section" v-if="groups.data.nodes.length">
      <div class="panel-heading row wrap"><h2>{{ tr('目录间的依赖','Module imports') }}</h2><div class="spacer"></div><span class="badge static">{{ tr('静态分析','Static') }}</span></div>
      <p class="inline-note">{{ tr('按目录合并 import，箭头指向被引用模块，数字表示文件对数。点框或线筛选下表。','Imports grouped by folder. Arrows point to targets. Numbers count file pairs. Select a node or edge to filter the table.') }}</p>
      <Diagram :graph="groups.data" @module="filter({ name: $event })" @bundle="filter({ pair: $event })" />
      <p class="inline-note" v-if="groups.ordered.length > 12 || groups.groups.filter(b=>b.from!==b.to).length > 26">
        {{ tr('图中最多展示 12 个目录和 26 组跨目录依赖。下表可检索所有目录。','The diagram shows up to 12 folders and 26 links. Search all folders below.') }}
      </p>
    </section>
    <section v-if="groups.groups.length" class="panel section">
      <div class="row wrap panel-heading">
        <h2>{{ tr('目录引用','Directory links') }} · {{ count(bundles.length) }}</h2><div class="spacer"></div>
        <button v-if="relation" class="link" @click="filter()">{{ tr('清除筛选','Clear filter') }}<X /></button>
        <label class="search"><Search /><input v-model="q" @input="limit=40" :placeholder="tr('搜索目录','Find folder')" :aria-label="tr('搜索目录','Find folder')"/></label>
      </div>
      <details v-for="b in bundles.slice(0,limit)" :key="JSON.stringify([b.from,b.to])" class="fold" :open="!!relation?.pair">
        <summary><code>{{ b.from }} → {{ b.to }}</code> <span class="badge">{{ b.edges.length }}</span></summary>
        <button v-for="e in b.edges" :key="e.id" class="edge list-item" @click="openClaim(e.claimId)">
          <code>{{ fileOf(e.from) }}</code><ArrowRight class="teal"/><code>{{ fileOf(e.to) }}</code><ScanLine/>
        </button>
      </details>
      <button v-if="bundles.length > limit" class="more" @click="limit += 40">{{ tr('加载更多','Load more') }}</button>
    </section>
    <p v-else class="panel empty">{{ tr('没有发现可关联的内部模块。','No linked modules found.') }}</p>
  </template>
  <section v-else class="panel section">
    <div class="panel-heading row wrap">
      <h2>{{ tr('HTTP 请求路径','HTTP request paths') }} · {{ routes.length }}</h2><span class="badge static">{{ tr('静态分析','Static') }}</span>
      <div class="spacer"></div>
      <label v-if="report.routes.length" class="search"><Search /><input v-model="q" @input="selected = 0" :placeholder="tr('搜索接口或方法','Find endpoint')" :aria-label="tr('搜索接口或方法','Find endpoint')"/></label>
    </div>
    <div v-if="route" class="route-browser">
      <div class="route-list">
        <button v-for="(r,i) in routes" :key="r.entry.claimId" :class="{ chosen: route === r }" @click="selected = i">
          <span :class="['verb', r.method]">{{ r.method }}</span><code class="break">{{ r.path }}</code>
        </button>
      </div>
      <div class="route-trace">
        <div class="row wrap"><span :class="['verb', route.method]">{{ route.method }}</span><strong class="break">{{ route.path }}</strong></div>
        <p class="small muted">{{ tr('按源码展示直接引用。多个服务按出现位置列出，实际执行顺序取决于请求。','Direct references in source order. Service execution depends on the request.') }}</p>
        <button v-for="item in points" :key="item.p.claimId" class="route-step" @click="openClaim(item.p.claimId, item.p)">
          <span class="rail"><i></i></span>
          <div class="min"><small>{{ item.title }}</small><strong class="break">{{ item.p.name }}</strong><code class="break">{{ item.p.file }}:{{ item.p.line }}</code></div>
          <ChevronRight />
        </button>
        <p class="small muted" v-if="!route.services.length">{{ tr('只展示能静态确定的部分。','Only statically identified steps are shown.') }}</p>
      </div>
    </div>
    <p v-else class="empty">{{ q ? tr('没有匹配的接口。','No matching endpoints.') : tr('没有识别到 Xeno / Koa 的字面量路由。','No literal Xeno / Koa routes detected.') }}</p>
  </section>
</template>
