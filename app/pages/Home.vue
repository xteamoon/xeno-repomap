<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { ArrowRight, Box, ChevronRight, CircleCheck, Clock3, FileCode2, FolderGit2, GitCommitHorizontal,
  GitFork, Info, LoaderCircle, RefreshCw, Search, SlidersHorizontal, Sparkles, X } from '@lucide/vue';
import { finished, type Settings, type Job } from '../shared/contracts.ts';
import { request } from '../shared/client.ts';
import { color, count, date, lang, size, tr, url } from './state.ts';
import Terrain from './Terrain.vue';

const settings = shallowRef<Settings>();
const input = ref('');
const ai = ref(false);
const filter = ref('');
const error = ref('');
const saving = ref(false);
const jobs = shallowRef<Job[]>([]);
const loading = ref(true);
const dialog = ref<HTMLDialogElement>();
const field = ref<HTMLInputElement>();
const filtered = computed(() => jobs.value.filter(j => [j.input, j.name].join(' ').toLowerCase().includes(filter.value.trim().toLowerCase())));
const status = computed(() => ({
  done: tr('已完成','Complete'), running: tr('分析中','Running'), queued: tr('排队中','Queued'),
  failed: tr('失败','Failed'), cancelled: tr('已停止','Stopped'),
}));
let timer: number;
const ctrl = new AbortController();
async function refresh() {
  window.clearTimeout(timer);
  loading.value = true;
  try {
    const { signal } = ctrl;
    if (!settings.value) settings.value = await request<Settings>('/settings', { signal });
    jobs.value = await request<Job[]>('/jobs', { signal });
    if (jobs.value.some(j => !finished(j.status))) timer = window.setTimeout(refresh, 1800);
  } catch (err) { if (!ctrl.signal.aborted) error.value = (err as Error).message; }
  finally { loading.value = false; }
}
onMounted(refresh);
onUnmounted(() => { ctrl.abort(); window.clearTimeout(timer); });

function fill(path: string) {
  error.value = '';
  input.value = path;
  field.value?.focus();
}
async function start() {
  if (saving.value || !input.value.trim()) return;
  saving.value = true;
  error.value = '';
  try {
    const job = await request<Job>('/jobs', { data: { input: input.value.trim(), ai: ai.value, language: lang.value } });
    location.hash = url('overview', job.id);
  } catch (err) { error.value = (err as Error).message; }
  finally { saving.value = false; }
}
</script>

<template>
  <main class="home">
    <section class="hero">
      <Terrain />
      <div class="hero-content">
        <div class="eyebrow"><span></span> REPOSITORY EXPLORER</div>
        <h1>{{ tr('从源码读懂仓库','Explore a codebase') }}</h1>
        <p>{{ tr('查看技术栈、模块依赖和请求路径，点开任一结论核对源码。','Trace the stack, imports and request paths back to the lines that explain them.') }}</p>
        <form class="repo-input" @submit.prevent="start">
          <FolderGit2 />
          <input ref="field" v-model="input" :aria-label="tr('仓库地址','Repository')" :placeholder="tr('粘贴本地绝对路径或 GitHub 仓库地址','Local path or GitHub repository URL')" required autocomplete="off" spellcheck="false" @input="error = ''" />
          <button type="submit" :disabled="saving">{{ tr('开始分析','Analyze') }}<LoaderCircle class="spin" v-if="saving"/><ArrowRight v-else /></button>
        </form>
        <div class="suggestions" v-if="settings">
          <span v-if="settings.xeno || settings.demo">{{ tr('快速填入','Try') }}</span>
          <button v-if="settings.xeno" @click="fill(settings.xeno)"><Box />{{ tr('Xeno 框架','Xeno framework') }}</button>
          <button v-if="settings.demo" @click="fill(settings.demo)"><FileCode2 />{{ tr('订单示例','Shop demo') }}</button>
          <div class="spacer"></div>
          <button class="ai-switch" type="button" role="switch" :aria-checked="ai" @click="settings.model ? ai = !ai : dialog?.showModal()">
            <Sparkles />{{ tr('AI 分析','AI analysis') }} <span :class="{ enabled: ai }"></span>
          </button>
        </div>
        <p class="ai-warning" v-if="ai && settings?.model">{{ tr('本次会发送相关源码片段到','Relevant source excerpts will be sent to') }} {{ settings.model.endpoint }} · {{ settings.model.model }}</p>
      </div>
    </section>
    <div role="alert" class="notice warn" v-if="error">{{ error }}</div>
    <section class="history">
      <div class="row head-row">
        <h2>{{ tr('最近分析','Recent analyses') }}</h2>
        <span class="badge">{{ jobs.length }}</span>
        <div class="spacer"></div>
        <label class="search"><Search /><input v-model="filter" :placeholder="tr('搜索仓库','Find a repository')" :aria-label="tr('搜索仓库','Find a repository')"/></label>
        <button class="icon-button" @click="refresh" :aria-label="tr('刷新列表','Refresh')"><RefreshCw :class="{ spin: loading }"/></button>
        <button class="icon-button" @click="dialog?.showModal()" :aria-label="tr('本地设置','Local settings')"><SlidersHorizontal /></button>
      </div>
      <div class="panel">
        <div class="job columns">
          <span>{{ tr('仓库','Repository') }}</span><span>{{ tr('主要语言','Language') }}</span><span>{{ tr('文件 / 依赖','Files / links') }}</span><span>{{ tr('分析时间','Analyzed') }}</span><span>{{ tr('状态','Status') }}</span>
        </div>
        <a class="job result" v-for="j in filtered" :href="url('overview', j.id)" :key="j.id">
          <div class="row name">
            <div class="tile"><GitFork v-if="j.source === 'github'"/><FolderGit2 v-else /></div>
            <div class="min"><div class="row"><strong class="ellipsis">{{ j.name }}</strong><Sparkles v-if="j.ai" class="teal" /></div>
              <div class="subtle row small">
                {{ j.source === 'local' ? tr('本地','Local') : 'GitHub' }}
                <template v-if="j.summary?.commit"><GitCommitHorizontal />{{ j.summary.commit.slice(0,7) }}</template>
              </div>
            </div>
          </div>
          <div class="row job-lang"><i class="dot" :style="{ background: color(j.summary?.language) }"></i>{{ j.summary?.language || '—' }}</div>
          <div class="numbers">{{ count(j.summary?.files) }} <span class="subtle">/</span> {{ count(j.summary?.edges) }}</div>
          <span class="muted job-date">{{ date(j.createdAt) }}</span>
          <div><span :class="['status', j.status]">
            <CircleCheck v-if="j.status === 'done'"/><LoaderCircle v-else-if="!finished(j.status)" class="spin"/><Clock3 v-else/>
            {{ status[j.status] }}</span></div>
          <ChevronRight class="subtle"/>
        </a>
        <div v-if="!filtered.length" class="empty">
          <LoaderCircle v-if="loading" class="spin"/>
          <template v-else-if="filter">{{ tr('没有匹配的仓库','No matching repositories') }}</template>
          <template v-else>
            <FolderGit2 />
            <h3>{{ tr('还没有分析记录','No analyses yet') }}</h3>
            <p>{{ tr('填入仓库地址，生成第一份可追溯到源码的报告。','Enter a repository above to create your first report.') }}</p>
            <button v-if="settings?.demo" class="button" @click="fill(settings.demo)">{{ tr('试试订单示例','Try the shop demo') }}<ArrowRight/></button>
          </template>
        </div>
      </div>
      <div class="home-footer">
        <span class="row"><Info />{{ tr('快照和分析记录保存在本机。','Snapshots and reports are saved locally.') }}</span>
        <button class="link" @click="dialog?.showModal()">{{ tr('查看配置','View configuration') }}</button>
      </div>
    </section>
    <dialog ref="dialog" class="modal" aria-labelledby="prefs">
      <div class="row"><h2 id="prefs">{{ tr('本地设置','Local settings') }}</h2><div class="spacer"></div><button class="plain" @click="dialog?.close()" :aria-label="tr('关闭','Close')"><X /></button></div>
      <template v-if="settings">
        <h3>{{ tr('允许读取的目录','Allowed directories') }}</h3>
        <code v-for="s in settings.roots" :key="s">{{ s }}</code>
        <p>{{ count(settings.limits.maxFiles) }} {{ tr('个文件','files') }} · {{ size(settings.limits.maxFileBytes) }} / {{ tr('文件','file') }} · {{ size(settings.limits.maxTotalBytes) }} {{ tr('总计','total') }}</p>
        <h3>GitHub</h3><p>{{ settings.hasGithubToken ? tr('已配置令牌','Token configured') : tr('仅公共仓库','Public repositories only') }}</p>
        <h3>{{ tr('AI 分析','AI analysis') }}</h3>
        <p v-if="settings.model">{{ settings.model.model }} · {{ settings.model.endpoint }}</p>
        <p v-else>{{ tr('尚未配置模型。启动前设置 REPOMAP_API_KEY、REPOMAP_BASE_URL 和 REPOMAP_MODEL。','Model not configured. Set REPOMAP_API_KEY, REPOMAP_BASE_URL and REPOMAP_MODEL before starting the server.') }}</p>
        <p>{{ tr('默认仅在本机做静态分析。开启 AI 后，模型会读取相关源码片段。','Static analysis stays local. With AI enabled, the model can read relevant source excerpts.') }}</p>
      </template>
    </dialog>
  </main>
</template>
