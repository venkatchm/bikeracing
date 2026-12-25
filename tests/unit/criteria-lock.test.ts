import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { expect, test } from 'vitest';
test('acceptance criteria match their lock', () => {
  const h = createHash('sha256').update(readFileSync('verification/criteria.ts')).digest('hex');
  expect(h, 'criteria.ts changed: needs owner sign-off and an entry in verification/CHANGES.md').toBe(readFileSync('verification/criteria.lock', 'utf8').trim());
});
