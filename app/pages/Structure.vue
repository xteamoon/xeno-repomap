<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, Search } from '@lucide/vue';
import type { TreeEntry } from '../evidence/types.ts';
import { archive, count, openFile, report, tr } from './state.ts';

const tree = computed(() => report.value.sections.structure.data!);
const expanded = ref(new Set<string>());
const search = ref('');
const limit = ref(180);
const q = computed(() => search.value.trim().toLowerCase());
const rows = computed(() => {
  const result: { item: TreeEntry; depth: number }[] = [];
  function visit(items: TreeEntry[], depth: number) {
    for (const item of items) {
      if (!q.value || (item.type === 'file' && item.path.toLowerCase().includes(q.value))) result.push({ item, depth });
      if (item.children && (q.value || expanded.value.has(item.path))) visit(item.children, depth + 1);
    }
  }
  visit(tree.value.root.children ?? [], 0);
  return result;
});
function toggle(item: TreeEntry) {
  if (item.type === 'file') { openFile(item.path); return; }
  if (expanded.value.has(item.path)) expanded.value.delete(item.path);
  else expanded.value.add(item.path);
}
</script>

<template>
  <section class="panel">
    <div class="row panel-heading wrap">
      <h2>{{ count(tree.totals.files) }} {{ tr('个文件','files') }}</h2>
      <div class="spacer"></div>
      <button class="link" v-if="expanded.size && !q" @click="expanded.clear()">{{ tr('全部折叠','Collapse') }}</button>
      <label class="search"><Search /><input v-model="search" :placeholder="tr('搜索相对路径','Search paths')" :aria-label="tr('搜索相对路径','Search paths')" @input="limit = 180" /></label>
    </div>
    <p class="inline-note" v-if="archive">{{ tr('离线文件中只保存被引用的源码片段。','Only cited excerpts are included in this file.') }}</p>
    <button class="list-item row tree" v-for="{ item, depth } in rows.slice(0,limit)" :key="item.path" :disabled="!!item.kind" @click="toggle(item)" :title="item.path">
      <span class="indent" :style="{ width: (q ? 0 : Math.min(depth,8) * 16) + 'px' }"></span>
      <template v-if="item.type === 'directory'">
        <ChevronDown v-if="expanded.has(item.path)" /><ChevronRight v-else/>
        <FolderOpen v-if="expanded.has(item.path)" class="teal"/><Folder v-else class="teal"/>
      </template>
      <template v-else><FileCode2 class="subtle file-icon" /></template>
      <code class="break">{{ q ? item.path : item.name }}</code>
      <div class="spacer"></div><span class="muted small">{{ item.type === 'directory' ? count(item.files) + tr(' 个文件',' files') : item.kind || item.language }}</span>
      <span class="subtle n-lines">{{ count(item.lines) }} {{ tr('行','lines') }}</span>
    </button>
    <div v-if="!rows.length" class="empty">{{ tr('没有匹配的文件','No matching files') }}</div>
    <button v-if="rows.length > limit" class="more" @click="limit += 180">{{ tr('加载更多','Load more') }} · {{ count(rows.length - limit) }}</button>
  </section>
</template>
