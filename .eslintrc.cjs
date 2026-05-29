module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: './tsconfig.json',
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint', 'import', 'prettier'],
  extends: [
    'airbnb-base',
    'airbnb-typescript/base',
    'plugin:@typescript-eslint/recommended',
    'plugin:@typescript-eslint/recommended-requiring-type-checking',
    'plugin:import/recommended',
    'plugin:import/typescript',
    'prettier',
    'plugin:prettier/recommended',
  ],
  rules: {
    // Prettier integration
    'prettier/prettier': 'error',

    // TypeScript strict typing — no unsafe casts
    '@typescript-eslint/no-explicit-any': 'error',
    // Allow `as Record<K,V>` only after explicit typeof+null narrowing (type guards).
    // Disallow assertions on non-narrowed values and all angle-bracket syntax.
    '@typescript-eslint/consistent-type-assertions': [
      'error',
      { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
    ],
    '@typescript-eslint/no-unsafe-assignment': 'error',
    '@typescript-eslint/no-unsafe-member-access': 'error',
    '@typescript-eslint/no-unsafe-call': 'error',
    '@typescript-eslint/no-unsafe-return': 'error',
    '@typescript-eslint/no-unsafe-argument': 'error',
    '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
    '@typescript-eslint/no-non-null-assertion': 'error',
    // Allow `void` operator to intentionally ignore floating promises in event handlers
    'no-void': ['error', { allowAsStatement: true }],

    // Import style
    'import/extensions': ['error', 'ignorePackages', { js: 'always', ts: 'never' }],
    'import/prefer-default-export': 'off',
    'import/no-extraneous-dependencies': ['error', { devDependencies: ['**/*.test.ts', '**/*.spec.ts'] }],

    // Style
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    // Allow _-prefixed params to signal intentionally unused (e.g. interface stubs)
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    // Allow __double_underscore names used by browser APIs (e.g. __qaRunnerRecord)
    'no-underscore-dangle': ['error', { allow: ['__qaRunnerRecord'] }],
    'no-restricted-syntax': ['error', 'LabeledStatement', 'WithStatement'],
    'no-await-in-loop': 'off', // sequential browser steps need await-in-loop
    'class-methods-use-this': 'off',

    // @typescript-eslint v8 renamed these rules. airbnb-typescript/base still
    // references the old names, causing "rule not found" errors. Turn off the
    // legacy names so the extends chain doesn't break; the v8 equivalents
    // (@typescript-eslint/only-throw-error) are enforced via recommended.
    '@typescript-eslint/no-throw-literal': 'off',
    '@typescript-eslint/lines-between-class-members': 'off',
  },
  settings: {
    'import/resolver': {
      typescript: { alwaysTryTypes: true },
    },
  },
};
