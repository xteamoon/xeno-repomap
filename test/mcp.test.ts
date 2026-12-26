import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Job, RepoReport } from '../app/shared/contracts.ts';
import { endpoint } from '../mcp/client.ts';
import { server, temp } from './helpers.ts';
import { modelServer } from './model.ts';

test('MCP 目标仅可设置为本机回环地址、端口', () => {
  assert.equal(endpoint('http://localhost:8093/'),'http://127.0.0.1:8093');
  for (const target of ['https://github.com','http://localhost:8093/api','http://localhost:8093/#data',
    'http://user@localhost:8093','http://127.0.0.1:65536', 'http://127.0.0.1:0']) {
    assert.throws(() => endpoint(target));
  }
});

async function connect(origin: string, cwd: string) {
  const client = new Client({name:'repomap-acceptance',version:'1.0.0'});
  const transport = new StdioClientTransport({
    command:process.execPath, args:['--experimental-strip-types',path.resolve('mcp/index.ts')],
    cwd, env:{ REPOMAP_URL:origin }, stderr:'pipe',
  });
  const errors:string[]=[];
  client.onerror = err => errors.push(err.message);
  transport.stderr?.on('data', () => {}); // Node 22 的实验警告只在 stderr 出现。
  await client.connect(transport);
  const tool = async (name:string, args: Record<string,unknown> = {}) => client.callTool({name:'repomap_'+name,arguments:args});
  async function ok<T>(name:string,args: Record<string,unknown> = {}) {
    const data = await tool(name,args);
    assert.ok(!data.isError, JSON.stringify(data.content));
    assert.ok(data.structuredContent);
    const content = (data.content as Array<{text:string}>)[0];
    assert.deepEqual(JSON.parse(content.text),data.structuredContent);
    assert.ok(!content.text.includes(path.resolve('..')), '不应返回本机工作区路径');
    assert.doesNotMatch(content.text,/loopback-test-key/);
    return data.structuredContent as T;
  }
  return { client, tool, ok, errors };
}

test('官方 MCP SDK 通过独立进程控制任务，并与 HTTP 报告逐项对照', {timeout:45000}, async t => {
  const dir = await temp(t);
  const model = await modelServer('pause');
  t.after(model.close);
  const api = await server(dir,model.config);
  t.after(api.close);
  const {client,tool,ok,errors} = await connect(api.origin,dir);
  t.after(() => client.close());
  const listing = (await client.listTools()).tools;
  assert.deepEqual(listing.map(tool => tool.name).sort(), ['analyze','cancel','config_status','deps','find_claims',
    'history','report','routes','setup','status'].map(s => 'repomap_'+s));
  const config = await ok<{model: {model:string};hasGithubToken:boolean}>('config_status');
  assert.equal(config.model.model, 'local-script');
  assert.equal(config.hasGithubToken,false);
  for (const [name,args] of [
    ['analyze',{input:'@demo',apiKey:'none'}], ['analyze',{input:'https://user@github.com/example/repo'}],
    ['config_status',{cmd:'abc'}], ['status',{id:'../bad'}], ['analyze',{input:'/',ai:false}],
  ] as const) {
    assert.equal((await tool(name,args)).isError,true,name);
  }
  const task = await ok<Job>('analyze',{input:'@demo'});
  assert.equal(task.ai,false);
  const id = task.id;
  assert.ok(!('input' in task));
  let s = await ok<Job>('status',{id});
  for (let i=0; i<90 && s.status !== 'done'; i++) {
    await delay(30);
    s = await ok<Job>('status',{id});
  }
  assert.equal(s.status,'done');
  assert.equal(model.requests.length,0);
  const report = await api.get<RepoReport>('/jobs/'+id+'/report');
  const summary = await ok<{stats:RepoReport['stats']}>('report',{id});
  assert.deepEqual(summary.stats, report.stats);
  assert.equal(s.summary?.claims, report.claims.length);
  const history = await ok<{items: Job[]}>('history',{query:'shop'});
  assert.equal(history.items[0].id,id);
  const setup = await ok<{steps:{command:string; evidence:{file:string}[]}[]}>('setup',{id});
  assert.deepEqual(setup.steps.map(s=>s.command),report.sections.setup.data?.steps.map(s=>s.command));
  assert.ok(setup.steps.every(s=>s.evidence.length));
  const links = await ok<{items:{from:string;to:string;claimId:string}[];total:number}>('deps',{id,query:'router/',direction:'from'});
  assert.equal(links.total,1);
  assert.equal(links.items[0].to,'app/controller/order-list.ts');
  const routes = await ok<{total:number;items:RepoReport['routes']}>('routes',{id,query:'GET /api/orders'});
  assert.equal(routes.total,1);
  assert.deepEqual(routes.items[0],report.routes.find(r=>r.method==='GET' && r.path==='/api/orders'));
  type Matches = {total:number;nextOffset?:number;items:{id:string;text:string;evidence:{file:string;excerpt?:string}[]}[]};
  const first = await ok<Matches>('find_claims',{id,limit:2});
  assert.equal(first.total,report.claims.length);
  assert.equal(first.nextOffset,2);
  assert.equal(first.items[0].evidence[0].excerpt,undefined);
  const next = await ok<Matches>('find_claims',{id,offset:first.nextOffset,limit:2});
  assert.equal(next.items[0].id,report.claims[2].id);
  const claimId = links.items[0].claimId;
  const cited = await ok<Matches>('find_claims',{id,claimId,includeCode:true,language:'en'});
  assert.equal(cited.total,1);
  assert.match(cited.items[0].evidence[0].excerpt!, /import type/);
  assert.equal(cited.items[0].text, report.translations?.en?.claims[claimId]);
  assert.equal((await ok<Job>('cancel',{id})).status,'done');
  const running = await ok<Job>('analyze',{input:'@demo',ai:true});
  await model.received;
  assert.equal((await ok<Job>('cancel',{id:running.id})).status,'cancelled');
  assert.equal((await ok<Job>('status',{id:running.id})).revision > 0,true);
  await api.close();
  const offline = await tool('config_status');
  assert.equal(offline.isError,true);
  assert.match(JSON.stringify(offline.content),/npm start/);
  assert.deepEqual(errors,[]);
});
