import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const layering = (message, ...group) => ({
  'no-restricted-imports': ['error', { patterns: [{ group, message }] }],
});

export default defineConfig(
  { ignores: ['**/dist/**', '**/node_modules/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,

  // Every picture must be reproducible from its seed.
  {
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use a seeded Rng (core/random/rng) so results are reproducible.',
        },
      ],
    },
  },

  // Dependencies only point one way: core ← render ← builtin ← apps.
  {
    files: ['packages/engine/src/core/**/*.ts'],
    rules: layering(
      'core is pure data and algorithms: no PixiJS, renderer or built-in plugins.',
      'pixi.js',
      '**/render/**',
      '**/builtin/**',
    ),
  },
  {
    files: ['packages/engine/src/render/**/*.ts'],
    rules: layering('The renderer must not depend on built-in plugins.', '**/builtin/**'),
  },
  {
    files: ['packages/engine/src/builtin/**/*.ts'],
    rules: layering(
      'Plugins describe what to draw; they never talk to PixiJS directly.',
      'pixi.js',
    ),
  },

  {
    files: ['apps/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.config.{js,ts}', 'apps/*/*.config.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
);
