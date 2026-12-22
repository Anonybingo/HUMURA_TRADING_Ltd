import { describe, expect, it } from 'vitest';
import en from '@/messages/en';
import fr from '@/messages/fr';
import rw from '@/messages/rw';

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value]] : leaves(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)[^}]*\}/g)].map((match) => match[1]).sort();

describe.each([
  ['rw', rw],
  ['fr', fr],
])('%s messages', (_locale, messages) => {
  const english = new Map(leaves(en));
  const translated = leaves(messages);

  it('has exactly the English keys', () => {
    expect(translated.map(([key]) => key).sort()).toEqual([...english.keys()].sort());
  });

  it('keeps every placeholder and leaves nothing empty', () => {
    for (const [key, value] of translated) {
      expect(value.trim(), key).not.toBe('');
      expect(placeholders(value), key).toEqual(placeholders(english.get(key)!));
    }
  });
});
