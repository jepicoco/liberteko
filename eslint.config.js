/**
 * Configuration ESLint (flat config, ESLint 9)
 *
 * - Backend / scripts / tests : règles recommandées, Node.js CommonJS.
 * - Frontend admin : scripts navigateur partagés entre pages (fonctions globales),
 *   donc no-undef/no-unused-vars sont désactivés à ce niveau pour éviter le bruit.
 */
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'frontend/vendor/**',
      'frontend/**/*.min.js',
      'logs/**',
      'coverage/**',
      'uploads/**',
      'public/**',
      'dist/**'
    ]
  },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: false }],
      'prefer-const': 'warn',
      'no-var': 'warn',
      'eqeqeq': ['warn', 'smart'],
      'no-console': 'warn',
      // Déclarations lexicales dans les `case` : à corriger progressivement (30 occurrences héritées)
      'no-case-declarations': 'warn'
    }
  },
  {
    // Scripts CLI, configuration et migrations : la sortie console est légitime
    files: ['backend/scripts/**/*.js', 'backend/config/**/*.js', 'database/**/*.js', 'scripts/**/*.js', 'backend/utils/test-logger.js'],
    rules: { 'no-console': 'off' }
  },
  {
    files: ['frontend/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...globals.browser,
        bootstrap: 'readonly',
        Swal: 'readonly',
        Quill: 'readonly',
        Sortable: 'readonly',
        Html5Qrcode: 'readonly',
        Html5QrcodeScanner: 'readonly',
        Chart: 'readonly',
        TomSelect: 'readonly',
        flatpickr: 'readonly',
        JsBarcode: 'readonly',
        Quagga: 'readonly'
      }
    },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-console': 'off'
    }
  },
  {
    files: ['tests/**/*.js', '**/*.test.js'],
    languageOptions: { globals: { ...globals.jest, ...globals.node } },
    rules: { 'no-console': 'off' }
  }
];
