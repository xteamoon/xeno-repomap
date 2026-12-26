<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Crosshair, Download, Maximize2, Minus, Plus } from '@lucide/vue';
import { count, graph, openClaim, openFile, report, tr } from './state.ts';
import { landscape, svgDownload, type Dot } from './mapTools.ts';

const props = defineProps<{ selected?: string; compact?: boolean }>();
const emit = defineEmits<{ select: [id: string]; expand: [] }>();
const host = ref<HTMLElement>();
const svg = ref<SVGSVGElement>();
const width = ref(700);
const height = computed(() => width.value < 500 ? 330 : props.compact ? 369 : 480);
let observer: ResizeObserver;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width) width.value = Math.max(240, Math.round(entry.contentRect.width));
  });
  observer.observe(host.value!);
});
onUnmounted(() => observer?.disconnect());
const map = computed(() => landscape(graph.value, width.value, height.value, props.selected));
const hover = ref('');
const focused = computed(() => hover.value || props.selected || '');
const nearby = computed(() => {
  const set = new Set<string>();
  if (!focused.value) return set;
  for (const link of map.value.links) {
    if (link.edge.from === focused.value) set.add(link.edge.to);
    if (link.edge.to === focused.value) set.add(link.edge.from);
  }
  return set;
});
const zoom = ref(1);
const x = ref(0);
const y = ref(0);
function scale(by: number, left = width.value / 2, top = height.value / 2) {
  const level = Math.min(6, Math.max(.6, zoom.value * by));
  x.value = left - (left - x.value) * level / zoom.value;
  y.value = top - (top - y.value) * level / zoom.value;
  zoom.value = level;
}
function center() { zoom.value = 1; x.value = y.value = 0; }
watch([() => props.selected, width], center);
let drag: { x: number; y: number; left: number; top: number } | undefined;
let moved = false;
function start(e: PointerEvent) {
  moved = false;
  if (e.button || (e.target as Element).closest('[role=button]') || !svg.value) return;
  svg.value.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, left: x.value, top: y.value };
}
function move(e: PointerEvent) {
  if (!drag) return;
  moved = true;
  x.value = drag.left + e.clientX - drag.x;
  y.value = drag.top + e.clientY - drag.y;
}
function pick(d: Dot) {
  if (moved) return;
  if (d.count) emit('select', d.node.id);
  else openFile(d.node.path!);
}
function save() { svgDownload(svg.value!, report.value.repo.name + '-map'); }
const labels = computed(() => {
  const dots = map.value.dots;
  const active = map.value.lookup.get(focused.value);
  const boxes: { x: number; y: number; w: number }[] = [];
  const items: { x: number; y: number; w: number; text: string; id: string }[] = [];
  const candidates = active ? [active, ...dots.filter(d => nearby.value.has(d.node.id))] : dots;
  for (const d of candidates) {
    if (items.length >= Math.min(15, Math.floor(width.value / 68))) break;
    const text = d.node.label.length > 24 ? d.node.label.slice(0, 21) + '…' : d.node.label;
    const w = Math.min(width.value - 6, text.length * 6.7 + 12);
    const x = Math.min(width.value - w - 3, Math.max(3, d.x - w / 2));
    const y = d.y + d.radius + 4;
    if (boxes.some(b => x < b.x + b.w + 5 && x + w + 5 > b.x && Math.abs(y - b.y) < 22)) continue;
    boxes.push({ x,y,w });
    items.push({ x,y,w,text, id:d.node.id });
  }
  return items;
});
</script>
<template>
  <div class="map" ref="host">
    <svg ref="svg" :width="width" :height="height" :viewBox="'0 0 ' + width + ' ' + height"
      :aria-label="tr('文件依赖地图','File dependency map')" @pointerdown="start" @pointermove="move"
      @pointerup="drag = undefined" @pointercancel="drag = undefined"
      @wheel.ctrl.prevent="scale($event.deltaY < 0 ? 1.12 : 1/1.12, $event.offsetX, $event.offsetY)">
      <g :transform="'translate(' + x + ',' + y + ') scale(' + zoom + ')'">
        <g v-for="l in map.links" :key="l.edge.id" :opacity="!focused ? 0.58 : l.edge.from === focused || l.edge.to === focused ? 1 : .12">
          <line :x1="l.source.x" :y1="l.source.y" :x2="l.target.x" :y2="l.target.y"
            :stroke="focused ? l.source.color : '#afc3ca'" :stroke-width="focused ? 1.7 : 1.05" />
          <line v-if="!compact" :x1="l.source.x" :y1="l.source.y" :x2="l.target.x" :y2="l.target.y"
            stroke="transparent" stroke-width="6" role="button" @click="openClaim(l.edge.claimId)">
            <title>{{ l.source.node.path }} → {{ l.target.node.path }}</title>
          </line>
        </g>
        <g v-for="(d,i) in map.dots" :key="d.node.id" role="button" :tabindex="i < 15 ? 0 : -1"
          :aria-label="d.node.path" @pointerenter="hover = d.node.id" @pointerleave="hover = ''" @focus="hover = d.node.id" @blur="hover = ''"
          @click="pick(d)" @keydown.enter="moved = false; pick(d)"
          :opacity="!focused || focused === d.node.id || nearby.has(d.node.id) ? 1 : .25">
          <title>{{ d.node.path }} · {{ d.count }}</title>
          <circle :cx="d.x" :cy="d.y" :r="d.radius + (focused === d.node.id ? 7 : 4)" :fill="d.color" :opacity="i < 14 || focused === d.node.id ? .17 : .045"/>
          <circle :cx="d.x" :cy="d.y" :r="d.radius" :fill="d.color" stroke="#fff" :stroke-width="1.15" />
        </g>
        <g pointer-events="none" v-for="b in labels" :key="b.id">
          <rect :x="b.x" :y="b.y" :width="b.w" height="17" rx="4" fill="#fff" fill-opacity=".89" />
          <text :x="b.x + b.w/2" :y="b.y + 12" text-anchor="middle" font-size="11" font-weight="550"
            font-family="ui-monospace,monospace" :fill="b.id === focused ? '#008574' : '#34485c'">{{ b.text }}</text>
        </g>
      </g>
    </svg>
    <div class="map-tools">
      <button v-if="compact" :title="tr('查看全部依赖','All dependencies')" @click="emit('expand')"><Maximize2 /></button>
      <button :title="tr('放大','Zoom in')" @click="scale(1.3)"><Plus /></button>
      <button :title="tr('缩小','Zoom out')" @click="scale(1 / 1.3)"><Minus /></button>
      <button :title="tr('复位','Reset')" @click="center"><Crosshair /></button>
      <button :title="tr('下载 SVG','Download SVG')" @click="save"><Download /></button>
    </div>
    <div v-if="hover" class="hover-name ellipsis">{{ map.lookup.get(hover)?.node.path }}</div>
    <div v-else-if="map.dots.length < map.total || map.links.length < graph.edges.length" class="hover-name">{{ tr('显示部分节点与连线','Showing a subset') }} · {{ count(map.dots.length) }} / {{ count(map.total) }}</div>
    <div class="legend">
      <span class="row" v-for="l in map.legend.slice(0, compact ? 4 : 8)" :key="l.name">
        <i class="dot" :style="{ background: l.color }"></i>{{ l.name }}
      </span>
      <span v-if="map.legend.length > (compact ? 4 : 8)" class="subtle">+{{ map.legend.length - (compact ? 4 : 8) }}</span>
    </div>
  </div>
</template>
