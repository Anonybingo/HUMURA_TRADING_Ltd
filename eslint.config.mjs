import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypescript,
  globalIgnores([
    '.next/**',
    'node_modules/**',
    'public/sw.js',
    'public/swe-worker-*.js',
    'next-env.d.ts',
    'supabase/**',
    'coverage/**',
  ]),
  {
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'react/no-danger': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      // Server code must verify tokens: getClaims() or getUser(), never the unverified getSession().
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='getSession']",
          message: 'Do not use getSession(). Use getClaims() or getUser().',
        },
      ],
    },
  },
  { files: ['scripts/**/*.mjs'], rules: { 'no-console': 'off' } },
]);
