<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ArrowLeft, ChevronDown, ChevronRight, CodeXml, Download, FileJson, Globe2, LoaderCircle, Monitor, Printer, X } from '@lucide/vue';
import { base, finished, jobId, type Job, type RepoReport } from '../shared/contracts.ts';
import { headers, request } from '../shared/client.ts';
import { shareable } from '../shared/sharing.ts';
import { archive, current, download, inspection, notify, tab, tabs, toast, toggleLanguage, tr, type Tab } from './state.ts';
import { follow } from './events.ts';
import Home from './Home.vue';
import Reader from './Reader.vue';
import Inspector from './Inspector.vue';
import PrintReport from './PrintReport.vue';

const id = ref('');
const job = shallowRef<Job>();
const error = ref('');
const polling = ref(false);
const exporting = ref(false);
const menu = ref<HTMLDetailsElement>();
const working = computed(() => job.value && !finished(job.value.status));
const stage = computed(() => ({
  queue: tr('排队中', 'Queued'), snapshot: tr('获取只读快照', 'Preparing snapshot'),
  static: tr('解析源码', 'Parsing code'), architecture: tr('分析系统架构', 'Mapping architecture'),
  flows: tr('分析业务流程', 'Tracing flows'), translate: tr('翻译说明', 'Translating notes'),
  save: tr('保存报告', 'Saving report'),
})[job.value?.stage ?? 'queue']);

function route() {
  const [, prefix, key, section] = location.hash.split('/');
  id.value = archive?.id ?? (prefix === 'report' && jobId.test(key ?? '') ? key : '');
  tab.value = tabs.includes(section as Tab) ? section as Tab : 'overview';
  if (menu.value) menu.value.open = false;
  inspection.value = undefined;
  window.scrollTo(0, 0);
}
function close(e: Event) { if (menu.value && !menu.value.contains(e.target as Node)) menu.value.open = false; }
route();
onMounted(() => {
  window.addEventListener('hashchange', route);
  document.addEventListener('click', close);
});
onUnmounted(() => {
  window.removeEventListener('hashchange', route);
  document.removeEventListener('click', close);
});

const attempt = ref(0);
watch([id, attempt], async ([key], _, onCleanup) => {
  if (archive) return;
  error.value = '';
  current.value = undefined;
  job.value = undefined;
  polling.value = false;
  if (!key) return;
  const controller = new AbortController();
  const { signal } = controller;
  onCleanup(() => controller.abort());
  const path = '/jobs/' + key;
  let revision = 0;
  function failed(err: unknown) { if (!signal.aborted) error.value = (err as Error).message; }
  function update(value: Job) {
    if (signal.aborted) return;
    job.value = value;
    if (value.revision <= revision) return;
    revision = value.revision;
    request<RepoReport>(path + '/report', { signal }).then(result => {
      if (revision === value.revision && !signal.aborted) {
        error.value = '';
        current.value = result;
      }
    }).catch(failed);
  }
  try {
    const first = await request<Job>(path, { signal });
    update(first);
    if (!finished(first.status) && !signal.aborted) await follow(key, signal, update, () => { polling.value = true; });
  } catch (err) { failed(err); }
}, { immediate: true });

async function cancel() {
  try { await request('/jobs/' + id.value + '/cancel', { data: {} }); }
  catch (err) { notify((err as Error).message); }
}

async function save(type: 'html' | 'json' | 'print') {
  const r = current.value!;
  if (menu.value) menu.value.open = false;
  if (type === 'print') { window.print(); return; }
  exporting.value = true;
  try {
    let blob: Blob;
    if (type === 'json') blob = new Blob([JSON.stringify(shareable(r), null, 2)], { type: 'application/json' });
    else {
      const res = await fetch(base + '/jobs/' + r.id + '/export', { headers: headers(), redirect: 'error' });
      if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) throw new Error(tr('导出失败', 'Export failed'));
      blob = await res.blob();
    }
    download(r.repo.name + '-repomap.' + type, blob);
  } catch (err) { notify((err as Error).message); }
  finally { exporting.value = false; }
}
</script>

<template>
  <div class="screen" :class="{ 'reader-page': id }">
    <header class="top">
      <div class="top-inner">
        <a class="brand" href="#/" :aria-label="tr('返回首页','Home')">
          <svg width="33" height="36" viewBox="0 0 36 38" fill="none" aria-hidden="true">
            <path d="m18 0 17 9.7-17 9.9L1 9.7z" fill="#11ac9b"/>
            <path d="m18 23.1 17-9.8V20l-17 9.7L1 20v-6.7z" fill="#087c78"/>
            <path d="m18 32.9 17-9.8v5.4L18 38 1 28.5v-5.4z" fill="#133d48"/>
            <path d="m10 9.8 8-4.7 8 4.7-8 4.7z" fill="#c6fff2"/>
          </svg>
          <span>Xeno <b>RepoMap</b></span>
        </a>
        <template v-if="id">
          <ChevronRight class="crumb-arrow muted" />
          <span class="crumb ellipsis">{{ current?.repo.name || job?.name }}</span>
        </template>
        <div class="spacer"></div>
        <span v-if="archive || !id" class="local muted">
          <Monitor /> {{ archive ? tr('离线报告','Offline report') : tr('本地工作台','Local workspace') }}
        </span>
        <button class="plain language" type="button" @click="toggleLanguage"><Globe2 />{{ tr('EN','中文') }}</button>
        <details ref="menu" v-if="current" class="menu" @keydown.esc="menu!.open = false">
          <summary class="button primary"><Download />{{ tr('导出','Export') }}<ChevronDown /></summary>
          <div class="popup panel">
            <button v-if="!archive" :disabled="exporting" @click="save('html')"><CodeXml />{{ tr('离线 HTML 报告','Offline HTML') }}</button>
            <button @click="save('json')"><FileJson />{{ tr('报告数据 JSON','Report JSON') }}</button>
            <button @click="save('print')"><Printer />{{ tr('打印 / 保存 PDF','Print / Save PDF') }}</button>
            <small>{{ tr('包含源码引用，分享前请检查。','Contains code excerpts. Review before sharing.') }}</small>
          </div>
        </details>
      </div>
    </header>
    <Home v-if="!id" />
    <template v-else>
      <div class="notice warn" v-if="current?.demonstration">{{ tr('学习样例 · Agent 由本机脚本模拟模型回复，静态分析来自订单示例。','Learning sample · A local script supplied model replies for the shop fixture.') }}</div>
      <div v-if="error" class="notice warn" role="alert">
        {{ error }} <button class="link" @click="attempt++">{{ tr('重试','Retry') }}</button>
      </div>
      <div v-if="working && job" class="notice" role="status">
        <LoaderCircle class="spin" /> <strong>{{ stage }}</strong>
        <span v-if="job.activity">{{ job.activity.agent }} · #{{ job.activity.round }} {{ job.activity.skill }}</span>
        <span v-if="polling">{{ tr('已切换为轮询','Polling for updates') }}</span>
        <button class="button" @click="cancel"><X />{{ tr('停止','Stop') }}</button>
      </div>
      <div v-else-if="job && (job.status === 'cancelled' || job.status === 'failed')" class="notice warn" role="alert">
        {{ job.status === 'cancelled' ? tr('分析已停止','Stopped') : job.error }}
        <span v-if="job.revision">{{ tr('已保留先前的结果。','Earlier results were saved.') }}</span>
      </div>
      <Reader v-if="current" :key="current.id" />
      <div class="waiting" v-else>
        <LoaderCircle class="spin" v-if="!error && (!job || working || job.revision)" />
        <h1>{{ job?.name || tr('加载分析','Loading analysis') }}</h1>
        <p v-if="working">{{ tr('离开页面不会中止任务，可从最近分析中继续查看。','You can leave this page. Open the job again from recent analyses.') }}</p>
        <a href="#/" class="button"><ArrowLeft />{{ tr('返回工作台','Back to workspace') }}</a>
      </div>
    </template>
    <Inspector v-if="current && inspection" />
    <div v-if="toast" role="status" class="toast">{{ toast }}</div>
  </div>
  <PrintReport v-if="current" />
</template>
