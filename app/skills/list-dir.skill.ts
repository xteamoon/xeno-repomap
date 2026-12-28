import type { SkillDefinition } from '@xteamoon/xeno';
import { listDirectory } from '../inference/reading.ts';
import { sessionOf, type SkillRunContext } from '../inference/session.ts';

const listDir: SkillDefinition = {
  name: 'list-dir',
  description:
    'List what is directly inside a directory of the repository: sub-directories (with how many files and lines they hold) and files (with their line count). Use it to find your way before reading files.',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'Directory, relative to the repository root, e.g. "src/server". Leave out for the top level.',
      },
    },
  },
  async execute(input: unknown, ctx: SkillRunContext) {
    const session = sessionOf(ctx);
    return listDirectory(session.index, (input as { path?: unknown } | null)?.path, session.reading);
  },
};

export default listDir;
