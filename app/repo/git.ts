import { spawn } from 'child_process';
import { RepoError } from './errors.ts';

export interface GitOptions {
  cwd?: string;
  timeoutMs?: number;
  /** Aborting it kills git; the call then rejects with the reason of the abort. */
  signal?: AbortSignal;
  /** Extra environment variables. Put credentials here, never in `args`. */
  env?: Record<string, string>;
}

/** A git command exited with a non-zero status. */
export class GitCommandError extends Error {
  readonly exitCode: number | null;
  readonly stderr: string;

  constructor(exitCode: number | null, stderr: string) {
    super(`git exited with code ${exitCode}: ${stderr.trim()}`);
    this.name = 'GitCommandError';
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/**
 * Run git without a shell and return its stdout.
 *
 * Hardening applied to every call:
 * - `core.fsmonitor=false`: a repository's own config must not make git run a program.
 * - `GIT_TERMINAL_PROMPT=0`: fail instead of waiting for a password nobody can type.
 * - `GIT_LFS_SKIP_SMUDGE=1`: do not download LFS objects during clone.
 */
export function runGit(args: string[], options: GitOptions = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    options.signal?.throwIfAborted();
    const child = spawn('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'credential.helper=', ...args], {
      cwd: options.cwd,
      env: {
        // 不向子进程传递模型配置、Git 重定向和宿主应用凭据。
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        SystemRoot: process.env.SystemRoot,
        HTTPS_PROXY: process.env.HTTPS_PROXY ?? process.env.https_proxy,
        NO_PROXY: process.env.NO_PROXY ?? process.env.no_proxy,
        GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_OPTIONAL_LOCKS: '0',
        GIT_ASKPASS: '',
        GIT_TERMINAL_PROMPT: '0',
        GIT_LFS_SKIP_SMUDGE: '1',
        LC_ALL: 'C',
        ...options.env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdout: Buffer[] = [];
    let stderr = '';
    let timedOut = false;
    const signal = options.signal;
    const onAbort = (): void => {
      child.kill('SIGKILL');
    };
    if (signal?.aborted) {
      onAbort();
    } else {
      signal?.addEventListener('abort', onAbort, { once: true });
    }

    const timeout = options.timeoutMs ?? 60_000;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);

    let size = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 16 * 1024 * 1024) {
        child.kill('SIGKILL');
        reject(new RepoError('TOO_LARGE', 'Git 文件清单超过 16 MiB，建议选择更小的目录。'));
      } else stdout.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf-8')).slice(-4096);
    });

    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (error.code === 'ENOENT') {
        reject(new RepoError('GIT_NOT_FOUND', 'git is required but was not found on PATH.'));
        return;
      }
      reject(error);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        reject(signal.reason instanceof Error ? signal.reason : new Error('git was stopped.'));
        return;
      }
      if (timedOut) {
        reject(
          new RepoError(
            'GIT_TIMEOUT',
            `git did not finish within ${Math.round(timeout / 1000)} seconds.`,
          ),
        );
        return;
      }
      if (code !== 0) {
        reject(new GitCommandError(code, stderr));
        return;
      }
      resolve(Buffer.concat(stdout));
    });
  });
}

/** Run git and return trimmed text output. */
export async function gitText(args: string[], options: GitOptions = {}): Promise<string> {
  return (await runGit(args, options)).toString('utf-8').trim();
}
