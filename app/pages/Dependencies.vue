<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowRight, FileCode2, ScanLine, Search, X } from '@lucide/vue';
import { count, fileOf, graph, openClaim, openFile, reason, report, tr } from './state.ts';
import NetworkMap from './NetworkMap.vue';

const props = defineProps<{initial?: string}>();
const selected = ref(props.initial || '');
const data = computed(() => report.value.sections.dependencies.data);
const list = ref<'links'|'unresolved'|'external'>('links');
const limit = ref(80);
const q = ref('');
const match = (s: string) => !q.value || s.toLowerCase().includes(q.value.trim().toLowerCase());
const edges = computed(() => graph.value.edges.filter(e =>
  (!selected.value || e.from === selected.value || e.to === selected.value) && (match(fileOf(e.from)) || match(fileOf(e.to)))));
const external = computed(() => data.value?.externals.filter(m => match(m.name)) || []);
const unresolved = computed(() => data.value?.unresolved.filter(m => match(m.file) || match(m.specifier)) || []);
const length = computed(() => list.value === 'links' ? edges.value.length : list.value === 'external' ? external.value.length : unresolved.value.length);
function show(key: typeof list.value, file = '') {
  selected.value = file;
  q.value = '';
  limit.value = 80;
  list.value = key;
}
</script>
<template>
  <template v-if="data">
    <section class="panel">
      <div class="panel-heading row wrap">
        <h2>{{ count(graph.edges.length) }} {{ tr('对文件依赖','file pairs') }}</h2><div class="spacer"></div>
        <span class="muted small">{{ count(data.imports.internal) }} {{ tr('处内部引用','internal imports') }} · {{ count(data.imports.builtin) }} {{ tr('处内置引用','built-ins') }}</span>
      </div>
      <NetworkMap v-if="graph.nodes.length" :selected="selected" @select="show('links', $event)" />
      <div class="inline-note">{{ tr('点节点筛选关联文件，点连线查看引用。箭头从引用方指向被引用方。','Select a node to filter files or a line to inspect the import. Arrows point from importer to target.') }}</div>
    </section>
    <section class="panel section">
      <div class="panel-heading row wrap">
        <div class="segments">
          <button :class="{ on: list === 'links' }" @click="show('links')">{{ tr('内部','Internal') }} {{ count(graph.edges.length) }}</button>
          <button :class="{ on: list === 'external' }" @click="show('external')">{{ tr('外部包','External') }} {{ count(data.externals.length) }}</button>
          <button :class="{ on: list === 'unresolved' }" @click="show('unresolved')">{{ tr('未解析','Unresolved') }} {{ count(data.imports.unresolved) }}</button>
        </div>
        <div class="spacer"></div>
        <label class="search"><Search /><input v-model="q" @input="limit=80" :placeholder="tr('搜索文件或包','Find file or package')" :aria-label="tr('搜索文件或包','Find file or package')" /></label>
      </div>
      <div class="inline-note row wrap" v-if="selected">
        <button class="link break" @click="openFile(fileOf(selected))"><FileCode2 />{{ fileOf(selected) }}</button>
        <span>{{ count(edges.length) }} {{ tr('条关联','links') }}</span><div class="spacer"></div>
        <button class="plain" @click="show('links')" :title="tr('清除筛选','Clear filter')"><X /></button>
      </div>
      <template v-if="list === 'links'">
        <button v-for="e in edges.slice(0,limit)" :key="e.id" class="edge list-item" @click="openClaim(e.claimId)">
          <code>{{ fileOf(e.from) }}</code><ArrowRight class="teal"/><code>{{ fileOf(e.to) }}</code><ScanLine />
        </button>
      </template>
      <template v-else-if="list === 'external'">
        <div class="inline-note">{{ count(data.imports.external) }} {{ tr('处外部引用，按包统计引用它的文件数。','external imports. The list counts importing files per package.') }}</div>
        <div class="list-item row" v-for="m in external.slice(0,limit)" :key="m.name">
          <code class="break">{{ m.name }}</code><div class="spacer"></div><span>{{ count(m.importers) }} {{ tr('个文件','files') }}</span>
        </div>
      </template>
      <template v-else>
        <div v-if="data.imports.unresolved > data.unresolved.length" class="inline-note">{{ tr('仅列出前','Showing first') }} {{ data.unresolved.length }} {{ tr('处','imports') }}</div>
        <button v-for="(m,i) in unresolved.slice(0,limit)" :key="i" class="list-item row" @click="openFile(m.file,m.line)">
          <code class="break">{{ m.file }}:{{ m.line }}</code><ArrowRight class="amber"/><code class="break">{{ m.specifier }}</code>
        </button>
      </template>
      <div v-if="!length" class="empty">{{ tr('没有匹配的引用','No matching imports') }}</div>
      <button v-if="length > limit" class="more" @click="limit += 80">{{ tr('加载更多','Load more') }} · {{ count(length - limit) }}</button>
    </section>
  </template>
  <div class="empty panel" v-else>{{ reason('dependencies') }}</div>
</template>
