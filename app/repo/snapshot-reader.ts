import { promises as fs } from 'fs';
import { createHash } from 'node:crypto';
import * as path from 'path';
import { isSensitivePath } from './sensitive.ts';
import {
  SNAPSHOT_FILES_DIR,
  SNAPSHOT_MANIFEST,
  SNAPSHOT_SCHEMA_VERSION,
  type SnapshotFile,
  type SnapshotManifest,
} from './snapshot.ts';

/**
 * Split text into lines the way the snapshot counts them: lines end at `\n`,
 * a final line without a newline still counts, and a trailing `\r` is not
 * part of the line.
 */
export function splitLines(text: string): string[] {
  if (text === '') {
    return [];
  }
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

/** Read access to one snapshot. */
export interface SnapshotReader {
  readonly manifest: SnapshotManifest;
  /** The manifest entry for a path, or undefined when the snapshot has no such file. */
  file(relativePath: string): SnapshotFile | undefined;
  /** Whether the snapshot has files below this path. */
  isDirectory(relativePath: string): boolean;
  /** The lines of a text file. Rejects for any path that is not a text file of this snapshot. */
  readLines(relativePath: string): Promise<string[]>;
}

/**
 * Open a snapshot directory written by `createSnapshot`.
 *
 * Every lookup goes through the manifest, so a path that is not listed there
 * (`../../etc/passwd`, an absolute path) never reaches the file system.
 */
export async function openSnapshot(snapshotDir: string, signal?: AbortSignal): Promise<SnapshotReader> {
  signal?.throwIfAborted();
  snapshotDir = await fs.realpath(snapshotDir);
  const raw = await fs.readFile(path.join(snapshotDir, SNAPSHOT_MANIFEST), 'utf-8');
  const manifest = JSON.parse(raw) as SnapshotManifest;
  if (manifest.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported snapshot version ${String(manifest.schemaVersion)} in ${snapshotDir}; expected ${SNAPSHOT_SCHEMA_VERSION}.`,
    );
  }

  const byPath = new Map<string, SnapshotFile>();
  const directories = new Set<string>();
  for (const file of manifest.files) {
    if (isSensitivePath(file.path) || path.isAbsolute(file.path) || file.path.includes('\\') ||
        file.path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Invalid snapshot path.');
    }
    byPath.set(file.path, file);
    let slash = file.path.lastIndexOf('/');
    while (slash > 0) {
      const directory = file.path.slice(0, slash);
      if (directories.has(directory)) {
        break;
      }
      directories.add(directory);
      slash = directory.lastIndexOf('/');
    }
  }
  const filesDir = path.join(snapshotDir, SNAPSHOT_FILES_DIR);

  return {
    manifest,
    file: (relativePath) => byPath.get(relativePath),
    isDirectory: (relativePath) => directories.has(relativePath),
    async readLines(relativePath) {
      signal?.throwIfAborted();
      const entry = byPath.get(relativePath);
      if (!entry || entry.kind !== 'text') {
        throw new Error(`Not a text file in this snapshot: ${relativePath}`);
      }
      const target = path.join(filesDir, ...entry.path.split('/'));
      if (await fs.realpath(target) !== target) throw new Error('Snapshot path changed.');
      const contents = await fs.readFile(target, { signal });
      if (contents.length !== entry.size || createHash('sha256').update(contents).digest('hex') !== entry.sha256) {
        throw new Error('快照内容和清单不一致，请重新分析。');
      }
      return splitLines(contents.toString('utf8'));
    },
  };
}
