import ts from 'typescript';
import type { Claim, Evidence } from '../evidence/types.ts';
import type { SnapshotReader } from '../repo/snapshot-reader.ts';

export interface RoutePoint {
  name: string;
  file: string;
  line: number;
  claimId: string;
}

export interface HttpRoute {
  method: string;
  path: string;
  entry: RoutePoint;
  controller?: RoutePoint;
  /** 同一方法直接引用的服务。按源码位置展示，不断言执行先后。 */
  services: RoutePoint[];
}

type Member = ts.MethodDeclaration;
type Factory = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;
const verbs = new Set(['get', 'put', 'post', 'delete', 'del', 'patch', 'options', 'head', 'all']);

function unwrap(expr: ts.Expression): ts.Expression {
  while (ts.isAsExpression(expr) || ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr) ||
    ts.isSatisfiesExpression(expr) || ts.isTypeAssertionExpression(expr)) expr = expr.expression;
  return expr;
}

function output(fn: Factory): ts.Expression | undefined {
  if (!fn.body) return;
  if (!ts.isBlock(fn.body)) return unwrap(fn.body);
  const returns = fn.body.statements.filter(ts.isReturnStatement);
  if (returns.length === 1 && returns[0].expression) return unwrap(returns[0].expression);
}

function getFactory(source: ts.SourceFile): Factory | undefined {
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) return statement;
    const expr = ts.isExportAssignment(statement) ? statement.expression :
      ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression) &&
        statement.expression.left.getText(source) === 'module.exports' ? statement.expression.right : null;
    if (expr && (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr))) return expr;
  }
}

/** 用 AST 作用域追溯 const 别名。拒绝字符串拼接、可变绑定、参数遮蔽和递归引用。 */
function resolve(expr: ts.Expression, factory: Factory, depth = 0, invoke = false): string[] {
  if (depth > 16) return [];
  const node = unwrap(expr);
  if (ts.isPropertyAccessExpression(node) || (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression))) {
    const base = resolve(node.expression, factory, depth + 1);
    if (!base.length) return [];
    const name = ts.isPropertyAccessExpression(node) ? node.name.text : (node.argumentExpression as ts.StringLiteral).text;
    return [...base, name];
  }
  if (ts.isCallExpression(node) && node.arguments.length === 0 && ts.isIdentifier(node.expression)) {
    return resolve(node.expression, factory, depth + 1, true);
  }
  if (!ts.isIdentifier(node)) return [];
  for (let scope: ts.Node | undefined = node.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope)) {
      const idx = scope.parameters.findIndex(p => ts.isIdentifier(p.name) && p.name.text === node.text);
      if (idx >= 0) return scope === factory && idx < 2 ? [idx === 0 ? 'app' : 'router'] : [];
    }
    if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
    for (const stmt of scope.statements) {
      if (!ts.isVariableStatement(stmt)) continue;
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || decl.name.text !== node.text) continue;
        if (!(stmt.declarationList.flags & ts.NodeFlags.Const) || !decl.initializer || decl.pos >= node.pos) return [];
        const value = unwrap(decl.initializer);
        if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
          const result = invoke && !value.parameters.length ? output(value) : undefined;
          return result ? resolve(result, factory, depth + 1) : [];
        }
        return !invoke ? resolve(value, factory, depth + 1) : [];
      }
    }
  }
  return [];
}

function visit(root: ts.Node, fn: (node: ts.CallExpression) => void) {
  const step = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) fn(node);
    ts.forEachChild(node, step);
  };
  step(root);
}

function handler(expression: ts.Expression, factory: Factory) {
  const arg = unwrap(expression);
  let ref = ts.isArrowFunction(arg) || ts.isFunctionExpression(arg) ? output(arg) : arg;
  if (!ref) return [];
  if (ts.isCallExpression(ref)) {
    ref = ref.expression;
    if (ts.isPropertyAccessExpression(ref) && ref.name.text === 'bind') ref = ref.expression;
  }
  return resolve(ref, factory);
}

function indexMethods(factory: Factory): Map<string, Member> {
  const result = new Map<string, Member>();
  const target = output(factory);
  if (!target || !ts.isClassExpression(target)) return result;
  for (const method of target.members) {
    if (ts.isMethodDeclaration(method) && method.body && ts.isIdentifier(method.name)) {
      result.set(method.name.text, method);
    }
  }
  return result;
}

const location = (node: ts.Node): Evidence & { startLine: number } => {
  const s = node.getSourceFile();
  const line = s.getLineAndCharacterOfPosition(node.getStart(s)).line + 1;
  return { file: s.fileName, startLine: line, endLine: line };
};

/**
 * 对照 Xeno 的 toModuleNames 将 app/controller/order-list.ts 映射到
 * app.controller.orderList。只索引约定目录，不加载第三方模块或执行目标项目。
 */
export async function analyzeRoutes(snapshot: SnapshotReader): Promise<{ routes: HttpRoute[]; claims: Claim[] }> {
  const routes: HttpRoute[] = [];
  const claims: Claim[] = [];
  const methods = new Map<string, { factory: Factory; members: Map<string, Member> } | null>();
  const routers: { root: string; factory: Factory }[] = [];
  for (const file of snapshot.manifest.files) {
    const match = /^(.*?\bapp)\/(router|controller|service)\/(.+)\.[tj]s$/.exec(file.path);
    if (!match || file.kind !== 'text' || /\.(?:d|spec|test)\.ts$/.test(file.path)) continue;
    const [, root, kind, relative] = match;
    const source = ts.createSourceFile(file.path, (await snapshot.readLines(file.path)).join('\n'), ts.ScriptTarget.Latest, true);
    const factory = getFactory(source);
    if (!factory) continue;
    if (kind === 'router') {
      routers.push({ root, factory });
    } else {
      const key = [root, kind, ...relative.replace(/[_-]([a-z])/gi, (_, next: string) => next.toUpperCase()).split('/')].join('.');
      methods.set(key, methods.has(key) ? null : { factory, members: indexMethods(factory) });
    }
  }
  function point(name: string, at: ts.Node, via?: ts.Node): RoutePoint {
    const pos = location(at);
    const claimId = 'route-' + (claims.length + 1);
    const evidence = via ? [location(via), pos] : [pos];
    claims.push({ id: claimId, source: 'static', text: name, evidence });
    return { name, claimId, file: pos.file, line: pos.startLine };
  }
  for (const { root, factory } of routers) {
    const lookup = (parts: string[], kind: string) => {
      if (parts.length < 4 || parts[0] !== 'app' || parts[1] !== kind) return;
      const module = methods.get([root, ...parts.slice(1, -1)].join('.'));
      const member = module?.members.get(parts.at(-1)!);
      if (module && member) return { name: parts.slice(2).join('.'), member, factory: module.factory };
    };
    visit(factory, (node) => {
      const [owner, verb, more] = resolve(node.expression, factory);
      const [url] = node.arguments;
      if (owner !== 'router' || more || !verbs.has(verb) || !url || !ts.isStringLiteralLike(url) || node.arguments.length < 2) return;
      const method = verb === 'del' ? 'DELETE' : verb.toUpperCase();
      const path = url.text;
      const entry = point(method + ' ' + path, url);
      const route: HttpRoute = { method, path, entry, services: [] };
      routes.push(route);
      const arg = node.arguments.at(-1)!;
      const controller = lookup(handler(arg, factory), 'controller');
      if (!controller) return;
      route.controller = point(controller.name, controller.member.name, arg);
      const used = new Set<string>();
      visit(controller.member.body!, call => {
        const svc = lookup(resolve(call.expression, controller.factory), 'service');
        if (svc && !used.has(svc.name)) {
          used.add(svc.name);
          route.services.push(point(svc.name, svc.member.name, call.expression));
        }
      });
    });
  }
  return { routes, claims };
}
