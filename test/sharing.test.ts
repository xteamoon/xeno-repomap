import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskText, shareable } from '../app/shared/sharing.ts';
import type { RepoReport } from '../app/shared/contracts.ts';

test('分享时遮盖常见凭据与个人主目录，原始引文留在本机', () => {
  const lines = ["    apiKey: 'example-value',", 'XENO_TOKEN=example-value', "Authorization: 'Bearer example-value'",
    '"password": "example-value"', 'https://user:example-value@github.com', 'path="/Users/example-value/Code"'];
  const original = { repo: { path: '/Users/example-value', name: 'demo' }, snippets: [{lines}], claims: [{text:lines[0]}] } as unknown as RepoReport;
  const safe = shareable(original);
  assert.doesNotMatch(JSON.stringify(safe), /example-value/);
  assert.match(JSON.stringify(original), /example-value/);
  assert.equal(safe.repo.path, undefined);
  assert.equal(safe.snippets[0].lines.length,lines.length);
  for (const text of ['"jsonwebtoken": "^4.5.6"', 'generate-password', 'foo.ts:100', 'const token = await read()']) {
    assert.equal(maskText(text), text);
  }
});
