#!/usr/bin/env node
/** Lists every phrase marked REVIEW-i18n, for the native-speaker review. */
import { readFileSync } from 'node:fs';

const FILES = [
  'src/messages/rw.ts',
  'src/messages/fr.ts',
  'src/messages/account/rw.ts',
  'src/messages/account/fr.ts',
  'supabase/migrations/20261219001000_reference_data.sql',
];

let total = 0;
for (const file of FILES) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (!line.includes('REVIEW-i18n')) return;
      total += 1;
      console.log(`${file}:${index + 1}  ${line.trim()}`);
    });
}
console.log(`\n${total} item(s) to review.`);
