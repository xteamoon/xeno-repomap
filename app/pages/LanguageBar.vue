<script setup lang="ts">
import { color, count, tr } from './state.ts';
import type { LanguageStat } from '../evidence/types.ts';

defineProps<{ languages: LanguageStat[]; compact?: boolean }>();
const pct = (n: number) => n > 0 && n < .001 ? '<0.1%' : (n * 100).toFixed(1) + '%';
</script>
<template>
  <div v-if="languages.length">
    <div class="language-bar"><span v-for="l in languages" :key="l.name" :title="l.name + ' ' + pct(l.share)" :style="{ flex: l.share, background: color(l.name) }"></span></div>
    <div class="lrow row" v-for="l in languages.slice(0, compact ? 5 : languages.length)" :key="l.name">
      <i class="dot" :style="{ background: color(l.name) }"></i>{{ l.name }}
      <span class="spacer"></span>
      <span v-if="!compact" class="muted">{{ count(l.files) }} {{ tr('个文件','files') }} · {{ count(l.lines) }} {{ tr('行','lines') }}</span>
      <strong>{{ pct(l.share) }}</strong>
    </div>
  </div>
  <p v-else class="muted">{{ tr('没有匹配的源码语言。','No matching source languages.') }}</p>
</template>
