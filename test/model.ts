import { createServer, type ServerResponse } from 'node:http';
import { once } from 'node:events';

type Call = { name: string; args: Record<string, unknown> };
interface Body {
  model: string;
  tools: { function: { name: string } }[];
  messages: Array<{ role: string; content: string }>;
}

const router = 'app/router/orders.ts';
const controller = 'app/controller/order-list.ts';
const evidence = (file: string, startLine: number, quote: string) => [{ file, startLine, endLine: startLine, quote }];
const route = evidence(router, 5, "router.get('/api/orders'");
const call = evidence(controller, 7, 'ctx.body = getOrders().list()');
const gateway = { kind: 'component', id: 'http', label: '订单路由', text: '注册获取订单的入口。', evidence: route };
const list = { kind: 'component', id: 'list', label: '订单控制器', text: '控制器调用服务读取订单。', evidence: call };

/** 固定回执仅用于样例测试。Xeno 的模型网关、工具执行器、会话、校验器和 HTTP 层不做替换。 */
function responseTo(body: Body): Call | undefined {
  const names = body.tools.map(t => t.function.name);
  const round = body.messages.filter(m => m.role === 'tool').length;
  if (names.includes('submit-translations')) {
    if (round) return;
    const content = body.messages.find(m => m.role === 'user')!.content;
    const texts = JSON.parse(content.slice(content.indexOf('['))) as { id: string; label?: string }[];
    const items = texts.map(t => ({ id: t.id, label: t.label ? 'Orders' : undefined, text: 'The order list is read on request.' }));
    return { name: 'submit-translations', args: { items } };
  }
  if (round === 0) return { name: 'static-facts', args: {} };
  if (round === 1) return { name: 'read-file', args: { path: router } };
  if (round === 2) return { name: 'read-file', args: { path: controller, startLine: 5, endLine: 9 } };
  if (names.includes('submit-claims')) {
    if (round === 3) {
      const wrong = evidence(router, 6, 'never in the actual code');
      return { name: 'submit-claims', args: { claims: [{ ...gateway, evidence: wrong }, list,
        { ...gateway, id: 'unsupported', text: '没有依据的结论', evidence: wrong }] } };
    }
    if (round === 4) {
      return { name: 'submit-claims', args: { claims: [gateway,
        { kind: 'relation', id: 'forward', from: 'http', to: 'list', label: '调用', text: '入口绑定控制器方法。', evidence: route }] } };
    }
  } else if (round === 3) {
    return { name: 'submit-flow', args: { claims: [
      { kind: 'flow', id: 'orders', label: '获取订单', text: '请求获取订单列表。', evidence: route },
      { kind: 'step', id: 'entry', order: 1, flow: 'orders', label: '接收请求', text: '路由收到 GET 请求。', evidence: route },
      { kind: 'step', id: 'read', order: 2, flow: 'orders', label: '读取列表', text: '调用订单服务。', evidence: call },
    ] } };
  }
}

function stream(res: ServerResponse, body: Body, call?: Call) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  const frame = (delta: unknown, finish_reason: string | null = null) => res.write('data: ' + JSON.stringify({
    id: 'chatcmpl-local', object: 'chat.completion.chunk', model: body.model, created: 1760000000,
    choices: [{ index: 0, delta, finish_reason }],
  }) + '\n\n');
  if (call) {
    const id = 'call_' + body.messages.length;
    const parts = JSON.stringify(call.args);
    frame({ role: 'assistant', tool_calls: [{ index: 0, type: 'function', id, function: { name: call.name, arguments: parts.slice(0, 4) } }] });
    frame({ tool_calls: [{ index: 0, function: { arguments: parts.slice(4) } }] });
    frame({}, 'tool_calls');
  } else {
    frame({ role: 'assistant', content: '完成' });
    frame({}, 'stop');
  }
  res.end('data: [DONE]\n\n');
}

export async function modelServer(mode: 'ok' | 'fail' | 'pause' = 'ok', latencyMs = 0) {
  const requests: Body[] = [];
  const received = Promise.withResolvers<void>();
  const server = createServer(async (req, res) => {
    try {
      if (req.url !== '/v1/chat/completions') { res.writeHead(404).end(); return; }
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw) as Body;
      requests.push(body);
      received.resolve();
      if (mode === 'pause') return;
      if (latencyMs) await new Promise(resolve => setTimeout(resolve, latencyMs));
      if (mode === 'fail') {
        res.writeHead(503, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'UPSTREAM_PRIVATE_ERROR' } }));
        return;
      }
      stream(res, body, responseTo(body));
    } catch (error) {
      res.writeHead(500).end();
      console.error(error);
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as { port: number }).port;
  const config = { REPOMAP_API_KEY: 'loopback-test-key', REPOMAP_MODEL: 'local-script', REPOMAP_BASE_URL: 'http://127.0.0.1:' + port + '/v1' };
  function close() {
    server.closeAllConnections();
    server.close();
  }
  return { config, requests, received: received.promise, close };
}
