import { readFile } from 'node:fs/promises';
import type { RepoReport } from '../shared/contracts.ts';
import { shareable } from '../shared/sharing.ts';

// 报告可以包含用户仓库里的 HTML。作为 JSON 数据读入，不能拼接到可执行的脚本中。
function data(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export async function exportHtml(report: RepoReport) {
  const [html, js, css, notices, license] = await Promise.all([
    'app/public/dist/index.html', 'app/public/dist/app.js', 'app/public/dist/app.css',
    'app/public/dist/licenses.md', 'third-party/elpis-repomap.LICENSE',
  ].map(file => readFile(file, 'utf8')));
  // 只导出报告及其已附带的代码片段，不打包任务输入、快照和原始 Trace。
  const copy = shareable(report);
  const content = [
    '<script type="application/json" id="repomap-report">' + data(copy) + '</script>',
    '<script type="application/json" id="repomap-licenses">' + data(license + '\n' + notices) + '</script>',
    '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script>',
  ].join('\n');
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";
  return html.replace('<head>', () => '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replace('<link rel="stylesheet" href="/dist/app.css">', () => '<style>' + css.replace(/<\/style/gi, '<\\/style') + '</style>')
    .replace('<script src="/dist/app.js"></script>', () => content);
}
