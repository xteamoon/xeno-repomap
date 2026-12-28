import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import type { Graph, GraphEdge, GraphNode } from '../evidence/types.ts';
import { download, palette } from './state.ts';

export function folder(file: string) {
  const parts = file.split('/');
  return parts.length === 1 ? './' : parts.slice(0, Math.min(parts.length - 1, /^(app|src|packages|lib|dist)$/.test(parts[0]) ? 2 : 1)).join('/');
}
export type Bundle = { from: string; to: string; edges: GraphEdge[] };
export function aggregate(graph: Graph) {
  const paths = new Map(graph.nodes.map(n => [n.id, folder(n.path ?? n.label)]));
  const bundles = new Map<string, Bundle>();
  const counts = new Map<string, number>();
  for (const edge of graph.edges) {
    const from = paths.get(edge.from)!;
    const to = paths.get(edge.to)!;
    counts.set(from, (counts.get(from) || 0) + 1);
    if (to !== from) counts.set(to, (counts.get(to) || 0) + 1);
    const pair = JSON.stringify([from, to]);
    if (!bundles.has(pair)) bundles.set(pair, { from, to, edges: [] });
    bundles.get(pair)!.edges.push(edge);
  }
  const groups = [...bundles.values()].sort((a,b) => b.edges.length - a.edges.length);
  const ordered = [...counts].sort((a,b) => b[1] - a[1]);
  const visible = new Set(ordered.slice(0, 12).map(([name]) => name));
  const data: Graph = {
    kind: 'dependencies', id: 'modules',
    nodes: [...visible].map(name => ({ id: name, label: name, path: name, kind: 'directory' })),
    edges: groups.filter(b => b.from !== b.to && visible.has(b.from) && visible.has(b.to)).slice(0, 26)
      .map((b,i) => ({ id: 'b' + i, from: b.from, to: b.to, label: String(b.edges.length), claimId: b.edges[0].claimId })),
  };
  return { data, groups, ordered };
}

export interface Dot extends SimulationNodeDatum {
  node: GraphNode;
  count: number;
  radius: number;
  group: string;
  color: string;
  cx: number;
  cy: number;
  x: number;
  y: number;
}
export function landscape(graph: Graph, width: number, height: number, selected?: string) {
  const counts = new Map<string, number>();
  for (const edge of graph.edges) for (const id of [edge.from, edge.to]) counts.set(id, (counts.get(id) || 0) + 1);
  const focus = new Set<string>();
  if (selected) {
    focus.add(selected);
    for (const e of graph.edges) {
      if (e.from === selected) focus.add(e.to);
      if (e.to === selected) focus.add(e.from);
    }
  }
  const files = graph.nodes.filter(n => n.kind === 'file' && (counts.has(n.id) || !graph.edges.length))
    .sort((a,b) => Number(focus.has(b.id)) - Number(focus.has(a.id)) || (counts.get(b.id) || 0) - (counts.get(a.id) || 0));
  const shown = files.slice(0, 320);
  const groups = new Map<string, number>();
  for (const n of shown) {
    const key = folder(n.path!);
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const legend = [...groups].sort((a,b) => b[1] - a[1]).map(([name, count],i) => ({name, count, color: palette[i % palette.length]}));
  const centers = new Map(legend.map((g,i) => {
    const angle = i * 2.4 - 0.4;
    const d = i === 0 && g.count > shown.length / 2 ? 0.14 : 0.29;
    return [g.name, { color: g.color, cx: width * (0.5 + d * Math.cos(angle)), cy: height * (0.5 + d * Math.sin(angle)) }];
  }));
  const dots = shown.map<Dot>((node, i) => {
    const group = folder(node.path!);
    const count = counts.get(node.id) || 0;
    const pos = centers.get(group)!;
    return { node, group, count, radius: Math.min(13, (shown.length < 16 ? 5 : 2.1) + Math.sqrt(count) * 1.3),
      ...pos, x: pos.cx + 44 * Math.cos(i * 2.4), y: pos.cy + 44 * Math.sin(i * 2.4) };
  });
  const lookup = new Map(dots.map(d => [d.node.id, d]));
  const links = graph.edges.filter(e => lookup.has(e.from) && lookup.has(e.to)).slice(0, 1300)
    .map(e => ({ source: lookup.get(e.from)!, target: lookup.get(e.to)!, edge: e }));
  const length = dots.length < 16 ? Math.min(width / 4, 155) : 41;
  const sim = forceSimulation<Dot>(dots).stop()
    .force('x', forceX<Dot>(d => d.cx).strength(0.1))
    .force('y', forceY<Dot>(d => d.cy).strength(0.16))
    .force('repel', forceManyBody().strength(-60).distanceMax(260))
    .force('edge', forceLink<Dot, typeof links[number]>(links).distance(length).strength(0.19))
    .force('avoid', forceCollide<Dot>(d => d.radius + (shown.length < 16 ? 35 : 5)));
  sim.tick(130);
  const xs = dots.map(d => d.x);
  const ys = dots.map(d => d.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const scaleX = Math.min(1.5, (width - 108) / (x1 - x0 || 1));
  const scaleY = Math.min(1.4, (height - 72) / (y1 - y0 || 1));
  for (const d of dots) {
    d.x = (d.x - (x0 + x1) / 2) * scaleX + width / 2;
    d.y = (d.y - (y0 + y1) / 2) * scaleY + height / 2;
  }
  return { dots, links, lookup, legend, total: files.length };
}

export function svgDownload(element: SVGSVGElement, name: string) {
  const copy = element.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('class');
  copy.setAttribute('style', 'background:#f9fcfc;font-family:Arial,sans-serif');
  const xml = new XMLSerializer().serializeToString(copy);
  download(name + '.svg', new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
}

export function mermaid(graph: Graph, label: (id: string | undefined, text: string) => string) {
  const ids = new Map(graph.nodes.map((n,i) => [n.id, 'n' + i]));
  const escape = (s: string) => s.replace(/[^\p{L}\p{N} ._/-]/gu, c => '#' + c.codePointAt(0) + ';');
  const rows = graph.nodes.map(n => '  ' + ids.get(n.id) + '["' + escape(label(n.claimId, n.label)) + '"]');
  for (const e of graph.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    const tag = e.label ? '|"' + escape(label(e.claimId, e.label)) + '"| ' : '';
    rows.push('  ' + ids.get(e.from) + ' --> ' + tag + ids.get(e.to));
  }
  return ['flowchart LR', ...rows].join('\n');
}
