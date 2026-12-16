import js from '@eslint/js';
import pluginQuery from '@tanstack/eslint-plugin-query';
import eslintConfigPrettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      '.wrangler/**',
      '.vitest/**',
      'coverage/**',
      'frontend/**',
      'worker-configuration.d.ts',
      '.agents/**',
      '.impeccable/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginQuery.configs['flat/recommended'],
  {
    files: ['src/client/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/worker/**',
                '../worker/**',
                '../../worker/**',
                'hono',
                'hono/*',
                'cloudflare:*',
              ],
              message: 'Client code must not import Worker runtime code directly.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/client/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['src/client/lib/api.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/worker/**', '../worker/**', '../../worker/**'],
              allowTypeImports: true,
              message: 'Client API helper may only use type-only imports from Worker modules.',
            },
            {
              group: ['hono', 'hono/*', 'cloudflare:*'],
              message: 'Client API helper must not import Worker runtime modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/worker/**/*.ts'],
    languageOptions: {
      globals: globals.worker,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/client/**',
                '../client/**',
                '../../client/**',
                '@/*',
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'react-router',
                'react-router/*',
              ],
              message: 'Worker code must not import client/React modules.',
            },
            {
              group: [
                'xlsx',
                'xlsx/*',
                '**/excel-parser',
                '**/excel-parser.*',
                '@shared/excel-parser',
              ],
              allowTypeImports: true,
              message:
                'ADR-0007: Worker must never import SheetJS/excel-parser runtime (10ms CPU Free Tier limit).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/client/**',
                '**/worker/**',
                '@/*',
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'hono',
                'hono/*',
                'cloudflare:*',
                'node:*',
              ],
              message: 'Shared code must remain runtime-agnostic.',
            },
            {
              group: [
                'xlsx',
                'xlsx/*',
                './excel-parser',
                '../excel-parser',
                '**/excel-parser',
                '**/excel-parser.*',
                '@shared/excel-parser',
              ],
              allowTypeImports: true,
              message:
                'ADR-0007: Only src/shared/excel-parser.ts may import SheetJS runtime so Worker-shared modules never pull xlsx into Workers Free.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/shared/excel-parser.ts', 'src/shared/excel-parser.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/client/**',
                '**/worker/**',
                '@/*',
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'hono',
                'hono/*',
                'cloudflare:*',
                'node:*',
              ],
              message: 'Shared code must remain runtime-agnostic.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.{mjs,ts}', '*.config.{js,ts}'],
    languageOptions: {
      globals: globals.node,
    },
  },
  eslintConfigPrettier,
);
