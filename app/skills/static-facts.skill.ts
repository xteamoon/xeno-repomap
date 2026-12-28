import type { SkillDefinition } from '@xteamoon/xeno';
import { viewFacts } from '../inference/facts.ts';
import { sessionOf, type SkillRunContext } from '../inference/session.ts';

const staticFacts: SkillDefinition = {
  name: 'static-facts',
  description:
    'What a program already read from the repository, so you do not have to work it out again: languages, frameworks and tools, manifests, the directories with their sizes, which directories import which (counted from import statements), and the most imported files. Call it first, without a path. Call it again with the path of a directory to see the same for that directory.',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'Optional. A directory, relative to the repository root, to look into.',
      },
    },
  },
  async execute(input: unknown, ctx: SkillRunContext) {
    const session = sessionOf(ctx);
    return viewFacts(session.facts, session.index, (input as { path?: unknown } | null)?.path);
  },
};

export default staticFacts;
