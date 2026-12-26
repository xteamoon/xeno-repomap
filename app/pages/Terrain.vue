<script setup lang="ts">
// 把一个高程场按斜投影画成网格。坐标固定，刷新时不会漂移。
function elevation(x: number, y: number) {
  const hill = (a: number, b: number, r: number, h: number) =>
    h * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / r);
  return hill(21, 14, 48, 137) + hill(31, 4, 26, 77) + hill(14, 24, 36, 86) +
    hill(33, 24, 52, 116) + hill(13, 12, 24, 51) + 4 * Math.sin(x / 2 + y / 3);
}
function point(i: number, j: number) {
  const x = 218 + (i - j) * 14;
  const y = -34 + (i + j) * 6.6 - elevation(i, j);
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}
const lines = Array.from({ length: 43 }, (_, i) => {
  const p = Array.from({ length: 43 }, (_, j) => point(j, i));
  return { ridge: 'M' + p.join('L'), cross: 'M' + p.map((_, j) => point(i, j)).join('L') };
});
const pins = [[21,14], [14,24], [33,24], [31,4], [28,17], [35,29], [24, 22], [16, 9]].map(([x,y]) => point(x,y));
</script>

<template>
  <svg class="terrain" viewBox="0 0 560 340" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="ocean" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#135a60" /><stop offset="1" stop-color="#0d2a3b" />
      </linearGradient>
      <linearGradient id="mesh" x1="0" x2=".2" y1="0" y2="1">
        <stop stop-color="#77ffda" /><stop offset=".38" stop-color="#2ac5ab" /><stop offset="1" stop-color="#176178" />
      </linearGradient>
      <radialGradient id="glow">
        <stop stop-color="#6dffce" stop-opacity=".7"/><stop offset="1" stop-color="#5ae4c5" stop-opacity="0" />
      </radialGradient>
      <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#9ee6d9" opacity=".32"/></pattern>
    </defs>
    <rect width="560" height="340" fill="url(#grid)" />
    <g stroke="url(#mesh)" stroke-width=".85" fill="none">
      <path v-for="l in lines" :key="l.ridge" :d="l.ridge + 'V620 H-600Z'" fill="url(#ocean)" stroke-opacity=".75"/>
      <path v-for="l in lines" :key="l.cross" :d="l.cross" stroke-opacity=".35"/>
    </g>
    <g v-for="([x,y],i) in pins" :key="i" :transform="'translate('+x+','+y+')'">
      <path d="M0 0v-32" stroke="#8dffde" stroke-dasharray="2,3" />
      <ellipse rx="8" ry="4.5" stroke="#9cffdf" fill="#0d686a" />
      <circle r="18" cy="-32" fill="url(#glow)" />
      <circle r="3.2" cy="-32" fill="#e2fff5" stroke="#56f5c5" />
    </g>
  </svg>
</template>
