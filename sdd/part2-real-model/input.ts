import { lstat, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { options } from '../../app/engine/options.ts';
import { gitText, runGit } from '../../app/repo/git.ts';
import { isSensitivePath } from '../../app/repo/sensitive.ts';
import type { SnapshotReader } from '../../app/repo/snapshot-reader.ts';

const literal = /\b\w*(?:secret|secre|signKey|password|apiKey|api_key|token|accessKey|privateKey)\w*["']?\s*[:=]\s*(["'`])([^\s"'`]{10,})\1/gi;

// Xeno 的签名常量也出现在测试和讲义里。先收集赋值，再同时遮盖其他文件里的同值引用。
async function maskCopy(input: string) {
  const files = (await runGit(['-C', input, 'ls-files', '-z'])).toString().split('\0');
  const texts = new Map<string, string>();
  const values = new Set<string>();
  for (const file of files) {
    if (!file || isSensitivePath(file)) continue;
    const target = path.join(input, file);
    if (!(await lstat(target)).isFile() || await realpath(target) !== target) continue;
    const buffer = await readFile(target);
    if (buffer.includes(0) || !buffer.equals(Buffer.from(buffer.toString()))) continue;
    const text = buffer.toString();
    texts.set(target, text);
    for (const match of text.matchAll(literal)) values.add(match[2]);
  }
  let changed = 0;
  for (const [target, text] of texts) {
    let safe = text;
    for (const value of values) safe = safe.replaceAll(value, '[MASK]');
    if (safe !== text) {
      await writeFile(target, safe);
      changed++;
    }
  }
  return changed;
}

// 本地浅克隆只取当前提交，既保留版本信息，又隔离未跟踪的个人材料和本地配置。
export async function withXeno<T>(work: (input: string, temp: string, commit: string, masked: number) => Promise<T>) {
  const source = await realpath(options().xeno);
  const commit = await gitText(['-C', source, 'rev-parse', 'HEAD']);
  const temp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'xeno-review-')));
  try {
    const input = path.join(temp, 'xeno');
    await runGit(['clone', '--no-local', '--no-tags', '--single-branch', '--depth=1', '--', source, input]);
    if (await gitText(['-C', input, 'rev-parse', 'HEAD']) !== commit) throw new Error('Xeno 提交发生变化');
    const masked = await maskCopy(input);
    return await work(input, temp, commit, masked);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function checkInput(snapshot: SnapshotReader, commit: string, masked: number, key?: string) {
  const { manifest } = snapshot;
  if (manifest.commit !== commit || manifest.dirty !== (masked > 0) || manifest.repoName !== 'xeno') {
    throw new Error('Xeno 输入与预期不符');
  }
  for (const file of manifest.files) {
    if (file.kind !== 'text') continue;
    const content = (await snapshot.readLines(file.path)).join('\n');
    // 额外查找当前凭据和常见明文模式。这里只能排除命中的模式，不能证明没有任何敏感信息。
    if ((key && (content.includes(key) || file.path.includes(key))) || content.match(literal) ||
        /\bsk-[\w-]{18,}|-----BEGIN (?:\w+ )?PRIVATE KEY-----/.test(content)) {
      throw new Error('快照疑含密钥，停止发送');
    }
  }
}
