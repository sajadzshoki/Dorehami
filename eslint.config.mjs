// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'
import prettier from 'eslint-config-prettier'

export default withNuxt(
  {
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // Scripts legitimately print to stdout; tests may build fixtures.
    files: ['scripts/**/*.{ts,mjs}', 'tests/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // Component props that are genuinely optional must be declared with an
    // `undefined` default, but `exactOptionalPropertyTypes` (required for the
    // strict typecheck) makes Vue's `withDefaults` reject that. The runtime
    // behaviour is correct either way, so the rule is off here by policy rather
    // than by sprinkling disables through every component.
    files: ['app/components/**/*.vue'],
    rules: { 'vue/require-default-prop': 'off' },
  },
  {
    // Plain JS tooling is not part of the typed TypeScript program.
    files: ['**/*.mjs', '**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  prettier,
)
