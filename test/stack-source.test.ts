import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { temp } from './helpers.ts';
import { Jobs } from '../app/engine/jobs.ts';
import { options } from '../app/engine/options.ts';

test('主工程直接引用的技术用源码定位，不借用示例版本，也不把注释或测试导入当成主项目事实', async t => {
  const dir = await temp(t);
  const repo = path.join(dir,'web');
  await mkdir(path.join(repo, 'fixtures'), {recursive:true});
  await writeFile(path.join(repo,'fixtures','package.json'), JSON.stringify({dependencies:{vue:'2.0.0',react:'18'}}));
  await writeFile(path.join(repo,'screen.vue'), [
    '<script setup lang="ts">', 'import {', '  ref,', "} from 'vue';", "import 'element-plus/es/styles';",
    "// import 'fastify';", '</script>',
  ].join('\n'));
  await writeFile(path.join(repo,'entry.test.ts'), "import 'react';");
  await writeFile(path.join(repo,'package.json'), JSON.stringify({dependencies:{'@vue-flow/core':'^1', zod:'4.6.7'}}));
  const jobs = new Jobs({ ...options(), dir:path.join(dir,'store'), roots:[dir] });
  async function run() {
    const j = await jobs.start({input:repo});
    assert.equal((await jobs.wait(j.id)).status,'done');
    return (await jobs.store.report(j.id))!;
  }
  const a = await run();
  const items = a.sections.stack.data!.items;
  const vue = items.find(i => i.id === 'vue')!;
  assert.equal(vue.scope,'primary');
  assert.equal(vue.version,undefined);
  assert.deepEqual(a.claims.find(c=>c.id === vue.claimId)!.evidence,[{file:'screen.vue',startLine:2,endLine:4}]);
  assert.match(a.translations!.en!.claims[vue.claimId],/screen.vue/);
  assert.equal(items.find(i=>i.id === 'react')?.scope,'auxiliary');
  assert.ok(!items.some(i=>i.id === 'fastify'));
  for (const id of ['element-plus','vue-flow','zod']) assert.equal(items.find(i=>i.id === id)?.scope,'primary',id);
  await writeFile(path.join(repo,'package.json'), JSON.stringify({dependencies:{vue:'3.5.47',xeno:'1.0.0'}}));
  const b = await run();
  assert.equal(b.sections.stack.data!.items.find(i=>i.id === 'vue')?.version,'3.5.47');
  assert.equal(b.claims.find(c=>c.id === vue.claimId)!.evidence[0].file,'package.json');
  assert.equal(b.sections.stack.data!.items.find(i=>i.id === 'xeno')?.version,'1.0.0', '仍能识别旧包名');
});
