<script setup lang="ts">
import { computed } from 'vue';
import { Copy, ScanLine } from '@lucide/vue';
import { copy, openClaim, reason, report, tr, translation } from './state.ts';

const setup = computed(() => report.value.sections.setup.data);
const requirement = computed(() => {
  const v = setup.value;
  return v?.nodeRequirement || v?.pythonRequirement || v?.goRequirement || v?.javaRequirement;
});
</script>
<template>
  <template v-if="setup">
    <div class="row wrap tags"><span>{{ setup.ecosystem }} {{ requirement }}</span><span>{{ setup.packageManager }}</span></div>
    <p class="muted block-note">{{ tr('以下命令来自项目声明。先检查脚本内容，再决定是否在自己的环境中执行。','Commands come from the project. Review the scripts before running them in your environment.') }}</p>
    <article class="panel section pad" v-for="(step,i) in setup.steps" :key="step.id">
      <div class="row"><span class="ordinal">{{ i + 1 }}</span>
        <h2>{{ translation?.steps[step.id]?.title ?? step.title }}</h2><div class="spacer"></div>
        <button class="link" @click="openClaim(step.claimId)"><ScanLine />{{ tr('查看依据','Evidence') }}</button>
      </div>
      <div class="terminal row" v-if="step.command"><code>{{ step.command }}</code><div class="spacer"></div>
        <button class="plain" @click="copy(step.command)" :aria-label="tr('复制命令','Copy command')"><Copy /></button>
      </div>
      <p class="muted" v-if="step.note">{{ translation?.steps[step.id]?.note ?? step.note }}</p>
    </article>
  </template>
  <p v-else class="empty panel">{{ reason('setup') || tr('没有发现可用的启动命令。','No setup commands found.') }}</p>
</template>
