import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..');
/* Everything here holds secrets or talks to the database with privileges. */
const GUARDED = [/^lib\/dal\//, /^lib\/payments\//, /^lib\/qr\//, /^services\//, /\.server\.ts$/];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe('server-only guard', () => {
  const guarded = walk(SRC)
    .map((file) => path.relative(SRC, file).split(path.sep).join('/'))
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts'))
    .filter((file) => GUARDED.some((pattern) => pattern.test(file)));

  it('covers at least one module', () => {
    expect(guarded.length).toBeGreaterThan(0);
  });

  it.each(guarded)("%s imports 'server-only'", (file) => {
    expect(readFileSync(path.join(SRC, file), 'utf8')).toMatch(/^import 'server-only';$/m);
  });
});
