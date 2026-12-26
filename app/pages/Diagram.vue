<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { Braces, Download, Maximize2, Minimize2 } from '@lucide/vue';
import dagre from '@dagrejs/dagre';
import type { Graph, GraphEdge, GraphNode } from '../evidence/types.ts';
import { copy, labelOf, openClaim, report, tr } from './state.ts';
import { mermaid, svgDownload } from './mapTools.ts';

const props = defineProps<{ graph: Graph }>();
const emit = defineEmits<{ module: [name: string]; bundle: [edge: GraphEdge] }>();
const svg = ref<SVGSVGElement>();
const fit = ref(window.innerWidth >= 760);
const arrow = 'arrow-' + useId();
const layout = computed(() => {
  const graph = props.graph;
  const flow = graph.kind === 'flow';
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: flow ? 'TB' : 'LR', nodesep: 28, ranksep: 62, marginx: 24, marginy: 24 });
  // 路径和模型标签均不作库内部的键。
  const ids = new Map(graph.nodes.map((n,i) => [n.id, 'node' + i]));
  const labels = graph.nodes.map((n,i) => {
    const raw = labelOf(n.claimId, n.label);
    const prefix = n.label.match(/^\d+\.\s*/)?.[0];
    const label = flow && prefix && !raw.startsWith(prefix) ? prefix + raw : raw;
    const width = Math.min(flow ? 435 : 224, Math.max(flow ? 260 : 132, Array.from(label).reduce((w,c) => w + (c.charCodeAt(0) > 255 ? 14 : 8), 34)));
    g.setNode('node' + i, { width, height: 46 });
    return label;
  });
  const tags = graph.edges.map((e,i) => {
    const label = e.label ? labelOf(e.claimId, e.label) : '';
    g.setEdge(ids.get(e.from)!, ids.get(e.to)!, { width: label ? Math.min(145, label.length * 12 + 12) : 0, height: label ? 22 : 0, labelpos: 'c' }, 'edge' + i);
    return label;
  });
  dagre.layout(g);
  const nodes = graph.nodes.map((n,i) => {
    const p = g.node('node' + i);
    return { n, label: labels[i], x: p.x, y: p.y, width: p.width };
  });
  const edges = graph.edges.map((e,i) => {
    const line = g.edge(ids.get(e.from)!,ids.get(e.to)!,'edge' + i);
    return { e, label: tags[i], points: line.points.map(p => p.x + ',' + p.y).join(' '), x: line.x, y: line.y };
  });
  return { nodes, edges, width: g.graph().width!, height: g.graph().height! };
});
function node(n: GraphNode) {
  if (n.claimId) openClaim(n.claimId);
  else emit('module', n.id);
}
function edge(e: GraphEdge) {
  if (props.graph.kind === 'dependencies') emit('bundle', e);
  else openClaim(e.claimId);
}
function save() { svgDownload(svg.value!, report.value.repo.name + '-' + props.graph.id); }
</script>
<template>
  <div class="diagram" v-if="layout.nodes.length">
    <div class="diagram-scroll" :class="{ fitted: fit }">
      <svg ref="svg" :viewBox="'0 0 '+layout.width+' '+layout.height" :width="layout.width" :height="layout.height" :aria-label="graph.title || graph.kind">
        <defs>
          <marker :id="arrow" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 10 5 0 10z" fill="#7996a2" />
          </marker>
        </defs>
        <g v-for="l in layout.edges" :key="l.e.id" role="button" tabindex="0" :aria-label="l.e.from+' → '+l.e.to" @click="edge(l.e)" @keydown.enter="edge(l.e)">
          <polyline :points="l.points" fill="none" stroke="#829da7" stroke-width="1.6" :marker-end="'url(#'+arrow+')'" />
          <polyline :points="l.points" fill="none" stroke="transparent" stroke-width="16" />
          <text v-if="l.label" :x="l.x" :y="l.y+4" text-anchor="middle" font-size="12" stroke="#f8fbfc" stroke-width="6" paint-order="stroke" fill="#415f72">
            {{ l.label.length > 13 ? l.label.slice(0,12)+'…' : l.label }}<title>{{ l.label }}</title>
          </text>
        </g>
        <g v-for="p in layout.nodes" :key="p.n.id" role="button" tabindex="0" :aria-label="p.label" @click="node(p.n)" @keydown.enter="node(p.n)">
          <rect :x="p.x-p.width/2" :y="p.y-23" :width="p.width" height="46" rx="8" stroke="#7ec4b8" fill="#eaf9f5"/>
          <text :x="p.x" :y="p.y+5" fill="#095e58" font-weight="600" font-size="13" text-anchor="middle">
            {{ p.label.length > p.width / 10 ? p.label.slice(0, Math.floor(p.width/10) - 1)+'…' : p.label }}<title>{{ p.label }}</title>
          </text>
        </g>
      </svg>
    </div>
    <div class="row diagram-actions">
      <button class="link" @click="copy(mermaid(graph, labelOf))"><Braces />{{ tr('复制 Mermaid','Copy Mermaid') }}</button>
      <button class="link" @click="fit = !fit">
        <Maximize2 v-if="fit" /><Minimize2 v-else />
        {{ fit ? tr('原始大小','Actual size') : tr('适应宽度','Fit width') }}
      </button>
      <button class="link" @click="save"><Download />SVG</button>
    </div>
  </div>
</template>
