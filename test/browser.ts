import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile, access, cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright-core';
import { server, temp } from './helpers.ts';
import { modelServer } from './model.ts';
import { exportHtml } from '../app/engine/export.ts';
import type { Job, RepoReport } from '../app/shared/contracts.ts';

async function chrome() {
  for (const file of [process.env.REPOMAP_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', chromium.executablePath()]) {
    if (file && await access(file).then(() => true, () => false)) return file;
  }
  throw new Error('请将 REPOMAP_CHROME 指向 Chrome 或 Chromium 的可执行文件。');
}

async function tab(page: Page, name: string) {
  await page.locator('nav a[href$="/' + name + '"]').click();
  await page.locator('[data-tab="' + name + '"]').waitFor();
}

async function fits(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, page.url() + ' 溢出 ' + overflow + ' px');
}

async function closeSource(page: Page) {
  await page.keyboard.press('Escape');
  await page.locator('.drawer').waitFor({state:'detached'});
}

test('工作台 · 从 Xeno 到离线报告', { timeout: 120000 }, async t => {
  const dir = await temp(t);
  const model = await modelServer('ok', 30);
  t.after(model.close);
  // 使用当前锁定的 npm 包作为待分析样本，避开工作区同级源码和 node_modules 的忽略规则。
  const framework = path.join(dir, 'xeno');
  const installed = path.dirname(fileURLToPath(import.meta.resolve('@xteamoon/xeno/package.json')));
  await cp(installed, framework, { recursive: true, filter: file => path.basename(file) !== 'node_modules' });
  const app = await server(path.join(dir, 'data'), {
    ...model.config, REPOMAP_XENO_DIR: framework, REPOMAP_ROOTS: [framework, path.resolve('fixtures')].join(path.delimiter),
  });
  t.after(app.close);
  const chromePath = await chrome();
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  t.after(() => browser.close());
  const errors: string[] = [];
  function listen(page: Page) {
    page.setDefaultTimeout(8000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 170)); });
    return page;
  }
  const page = listen(await browser.newPage({viewport:{width:1376,height:900}}));
  // 测试复制时将文本留在页面内，避免改写系统剪贴板。
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value:{writeText: async (text: string) => { document.body.dataset.copied = text; }}});
  });
  await page.goto(app.origin);
  await page.getByRole('button',{name:'Xeno 框架'}).click();
  assert.equal(await page.getByRole('textbox',{name:'仓库地址'}).inputValue(), app.settings.xeno);
  await page.getByRole('button',{name:'开始分析'}).click();
  await page.locator('.metrics').waitFor({timeout:20000});
  assert.equal(model.requests.length, 0);
  const xeno = (await app.get<Job[]>('/jobs'))[0];
  assert.equal((await app.wait(xeno.id)).status, 'done');
  const summary = await app.get<RepoReport>('/jobs/' + xeno.id + '/report');
  assert.ok(summary.routes.length > 0);
  assert.ok(await page.locator('.map circle').count() > 25);
  await fits(page);
  await t.test('依赖图、检索、行号、快照分页和回到引用', async () => {
    await page.locator('.map g[tabindex="0"]').first().press('Enter');
    await page.locator('[data-tab="dependencies"] .inline-note .link').waitFor();
    await page.locator('button.edge').first().click();
    await page.locator('.drawer .highlight').first().waitFor();
    await page.getByRole('button',{name:'查看快照文件'}).click();
    await page.locator('.pager span').first().waitFor();
    await page.getByRole('button',{name:'回到引文'}).click();
    await closeSource(page);
    await page.getByRole('button',{name:'清除筛选'}).click();
    await page.getByRole('textbox',{name:'搜索文件或包'}).fill('app/ai/');
    assert.ok((await page.locator('button.edge').count()) > 0);
    await page.getByRole('button',{name:/未解析/}).click();
    const unresolved = summary.sections.dependencies.data?.unresolved;
    if (unresolved?.length) {
      await page.locator('button.list-item').first().click();
      await page.locator('.drawer .highlight').first().waitFor();
      await closeSource(page);
    }
    await tab(page,'structure');
    await page.locator('.reader input').fill('dist/app/router/project.js');
    await page.locator('button.tree').first().click();
    await page.locator('.code-grid').waitFor();
    await closeSource(page);
    await tab(page,'stack');
    await page.locator('.stack-line').filter({hasText:'Xeno'}).first().click();
    await page.locator('.drawer .claim-text').waitFor();
    await closeSource(page);
    await page.getByRole('button',{name:'全部文件'}).click();
    assert.ok((await page.locator('.lrow').count()) >= 2);
  });
  await t.test('路由每段定位到定义，模块图可导出，命令能复制', async () => {
    await tab(page,'flows');
    await page.locator('.route-list button').filter({hasText:'/api/project/list'}).first().click();
    const route = summary.routes.find(r => r.path === '/api/project/list')!;
    const points = [route.entry, route.controller!, route.services[0]];
    assert.equal(await page.locator('.route-step').count(), points.length);
    for (const [i,p] of points.entries()) {
      await page.locator('.route-step').nth(i).click();
      await page.locator('.drawer .highlight').first().waitFor();
      assert.ok((await page.locator('.source-title').innerText()).includes(p.file + ':' + p.line));
      await closeSource(page);
    }
    const printed = await page.locator('.print-only p').filter({hasText:'GET /api/project/list'}).textContent();
    assert.equal(printed!.split(route.entry.file + ':' + route.entry.line).length,2);
    assert.ok(printed!.includes(route.services[0].file + ':' + route.services[0].line));
    assert.ok((await page.locator('.print-only').textContent())!.includes('跨目录文件依赖'));
    await tab(page,'architecture');
    await page.locator('.diagram svg g[role=button]').first().press('Enter');
    await page.locator('.reader .fold[open] button.edge').first().click();
    await closeSource(page);
    const svgDownload = page.waitForEvent('download');
    await page.locator('.diagram-actions button').last().click();
    const svg = await svgDownload;
    assert.match(await readFile(await svg.path(), 'utf8'), /<svg.*xmlns=/);
    await page.locator('.diagram-actions button').first().click();
    assert.match((await page.getAttribute('body','data-copied'))!, /^flowchart LR/);
    await tab(page,'setup');
    await page.locator('.terminal button').first().click();
    assert.equal(await page.getAttribute('body','data-copied'), summary.sections.setup.data?.steps[0].command);
    await page.locator('.language').click();
    assert.match(await page.locator('.reader h1').innerText(), /Setup/);
    await page.locator('.language').click();
  });
  await t.test('手机窄屏 · 全部页面无横向溢出', async () => {
    for (const width of [320,390]) {
      await page.setViewportSize({width, height:844});
      for (const name of ['overview','structure','dependencies','stack','architecture','setup','trace','flows']) {
        await tab(page, name);
        await fits(page);
      }
      await page.locator('.route-step').first().click();
      await fits(page);
      await closeSource(page);
    }
    await page.locator('.brand').click();
    await page.locator('.job.result').first().waitFor();
    await fits(page);
    await page.setViewportSize({width:1330,height:880});
  });
  let offline = '';
  let demo!: RepoReport;
  await t.test('显式启用 AI、断流轮询、调用回放、拒绝条目与下载', async () => {
    await page.getByRole('button',{name:'订单示例',exact:true}).click();
    await page.getByRole('switch').click();
    let interrupted = false;
    await page.route('**/events', async route => {
      interrupted = true;
      await route.fulfill({status:200, contentType:'text/event-stream', body:': EOF\n\n'});
    });
    await page.getByRole('button',{name:'开始分析'}).click();
    await page.locator('.metrics').waitFor();
    await page.locator('.notice[role=status]').waitFor({state:'detached'});
    assert.equal(interrupted, true);
    await page.unroute('**/events');
    const id = page.url().split('/report/')[1].split('/')[0];
    demo = await app.get<RepoReport>('/jobs/' + id + '/report');
    assert.equal(demo.runs.length,3);
    await tab(page,'architecture');
    await page.locator('.diagram').first().getByRole('button',{name:'订单控制器'}).click();
    await page.locator('.drawer .highlight').first().waitFor();
    await closeSource(page);
    await tab(page,'flows');
    await page.locator('.diagram svg').first().waitFor();
    await tab(page,'trace');
    await page.getByText('QUOTE_MISMATCH',{exact:true}).waitFor();
    await page.locator('.fold summary').first().click();
    await page.getByText('skill · read-file',{exact:true}).first().waitFor();
    const download = page.waitForEvent('download');
    await page.locator('.menu summary').click();
    await page.getByRole('button',{name:'离线 HTML 报告'}).click();
    offline = path.join(dir, 'demo.html');
    await (await download).saveAs(offline);
    const content = await readFile(offline,'utf8');
    assert.doesNotMatch(content, /loopback-test-key|<script src=|href="\/dist\//);
    assert.ok(!content.includes(path.resolve('..')));
    assert.match(content, /repomap-licenses/);
  });
  await app.close();
  await t.test('SSE 实时显示执行动态，停止后静态结果仍可读', async () => {
    const longModel = await modelServer('pause');
    const isolated = await server(path.join(dir, 'stopping'), longModel.config);
    try {
      await page.goto(isolated.origin);
      await page.getByRole('button',{name:'订单示例',exact:true}).click();
      await page.getByRole('switch').click();
      const stream = page.waitForResponse(res => res.url().endsWith('/events'));
      await page.getByRole('button',{name:'开始分析'}).click();
      assert.match((await stream).headers()['content-type'], /event-stream/);
      await page.locator('.metrics').waitFor();
      await longModel.received;
      await page.getByRole('button',{name:'停止'}).click();
      await page.getByRole('alert').filter({hasText:'已保留先前的结果'}).waitFor();
      await tab(page, 'stack');
      await page.locator('.stack-line').filter({hasText:'Xeno'}).first().waitFor();
    } finally {
      await isolated.close();
      longModel.close();
    }
  });
  await t.test('停服后查看离线引用、切换语言、打印六节和特殊字符转义', async () => {
    const local = listen(await browser.newPage());
    const remote: string[] = [];
    local.on('request', request => { if (/^https?:/.test(request.url())) remote.push(request.url()); });
    await local.context().setOffline(true);
    await local.goto(pathToFileURL(offline).href);
    await local.locator('.metrics').waitFor();
    await tab(local,'flows');
    await local.locator('.route-step').last().click();
    await local.locator('.highlight').first().waitFor();
    await closeSource(local);
    await local.locator('.language').click();
    await local.getByText('Orders',{exact:false}).first().waitFor();
    await local.emulateMedia({media:'print'});
    assert.equal(await local.locator('.print-only h2').count(),6);
    assert.ok(await local.locator('.print-only').isVisible());
    const pdf = await local.pdf({format:'A4',printBackground:true});
    assert.ok(pdf.toString('latin1',0,5) === '%PDF-' && pdf.length > 8000);
    const special = '</script><script>document.title="untrusted"</script> & <x> $&';
    demo.repo.name = special;
    demo.snippets[0].lines[0] = special;
    const testPath = path.join(dir,'special.html');
    await writeFile(testPath, await exportHtml(demo));
    await local.emulateMedia({media:'screen'});
    await local.goto(pathToFileURL(testPath).href);
    assert.equal(await local.locator('.reader h1').innerText(),special);
    assert.equal(await local.locator('script').count(),3);
    assert.deepEqual(remote,[]);
    assert.deepEqual(errors,[]);
  });
});
