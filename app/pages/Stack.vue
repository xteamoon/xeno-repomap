<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowUpRight, FileJson, ScanLine } from '@lucide/vue';
import { count, openClaim, openFile, primary, report, tr } from './state.ts';
import LanguageBar from './LanguageBar.vue';

const all = ref(false);
const data = computed(() => report.value.sections.stack.data!);
const items = computed(() => data.value.items.filter(i => all.value || i.scope === 'primary'));
const languages = computed(() => all.value ? data.value.languages.filter(l => l.share) : primary.value);
const categories = computed<Record<string,string>>(() => ({
  language: tr('语言','Language'), runtime: tr('运行环境','Runtime'), framework: tr('框架','Framework'),
  ui: tr('用户界面','UI'), state: tr('状态管理','State'), build: tr('构建','Build'), test: tr('测试','Testing'),
  lint: tr('代码检查','Lint'), 'package-manager': tr('包管理','Package manager'), monorepo:'Monorepo',
  database: tr('数据存储','Database'), api: 'API', ai:'AI', ci: 'CI', container: tr('容器','Container'), infra: tr('基础设施','Infrastructure'),
}));
</script>
<template>
  <section class="panel pad">
    <div class="row wrap"><h2>{{ tr('语言分布','Languages') }}</h2><div class="spacer"></div>
      <div class="segments">
        <button :class="{ on: !all }" @click="all = false">{{ tr('主工程','Primary') }}</button>
        <button :class="{ on: all }" @click="all = true">{{ tr('全部文件','All files') }}</button>
      </div>
    </div>
    <LanguageBar :languages="languages" />
    <p class="muted small">{{ all ? tr('包含示例、测试和文档中的代码。','Includes source in tests, examples and documentation.') :
      tr('按编程和标记语言的行数占比，排除常见的示例、测试、文档等目录。','Share of programming and markup lines outside common example, test and documentation locations.') }}</p>
  </section>
  <section class="panel section">
    <div class="row panel-heading"><h2>{{ tr('技术与工具','Technologies') }} <span class="badge">{{ items.length }}</span></h2>
      <div class="spacer"></div><span class="small muted">{{ tr('点开查看依据','Select for evidence') }}</span>
    </div>
    <button class="stack-line list-item" v-for="i in items" :key="i.id" @click="openClaim(i.claimId)">
      <strong>{{ i.name }}</strong><span class="muted">{{ categories[i.category] }}</span><code>{{ i.version || '—' }}</code>
      <span class="subtle">{{ i.scope === 'auxiliary' ? tr('辅助目录','Auxiliary') : count(i.locations) + tr(' 处',' locations') }}</span>
      <ScanLine />
    </button>
    <div class="empty" v-if="!items.length">{{ tr('未识别到技术声明。','No technologies detected.') }}</div>
  </section>
  <section v-if="data.manifests.length" class="panel section">
    <div class="panel-heading"><h2>{{ tr('依赖清单','Manifests') }} <span class="badge">{{ data.manifests.length }} / {{ count(data.manifestCount) }}</span></h2></div>
    <button v-for="m in data.manifests" :key="m.file" @click="openFile(m.file)" class="row list-item">
      <FileJson /> <code class="break">{{ m.file }}</code><div class="spacer"></div><span class="muted">{{ m.ecosystem }}</span><ArrowUpRight/>
    </button>
  </section>
</template>
