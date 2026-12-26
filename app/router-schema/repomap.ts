import type { RouterSchemaMap } from 'xeno/types/app.ts';
export default {
  '/api/repomap/jobs': {
    post: {
      body: {
        type: 'object', required: ['input'], additionalProperties: false,
        properties: {
          input: { type: 'string', minLength: 1, maxLength: 2048 },
          language: { enum: ['zh', 'en'] }, ai: { type: 'boolean' },
        },
      },
    },
  },
} satisfies RouterSchemaMap;
