import js from '@eslint/js'
import globals from 'globals'
import prettier from 'eslint-config-prettier'

export default [
  {
    ignores: [
      'dist/browser-polyfill.min.js',
      'node_modules/',
      'firefox-dist/',
      '.npm/',
    ],
  },
  js.configs.recommended,
  {
    files: ['dist/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: globals.browser,
    },
  },
  {
    files: ['.releaserc.js', 'eslint.config.js', 'build/**/*.mjs'],
    languageOptions: { sourceType: 'module', globals: globals.node },
  },
  {
    // The browser tests: Node code that also holds the functions run inside the
    // page and the service worker (page.evaluate, sw.evaluate). Those use the
    // globals of the extension, which are listed here.
    files: ['testing/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        chrome: 'readonly',
        ...Object.fromEntries(
          [
            '__qf', // the helper of testing/lib/env.mjs for the quick fill list
            'browser',
            'createPinRecord',
            'currentUrl',
            'getAccountsForPage',
            'getCredentialsForPage',
            'getPasswordForAccount',
            'handleInstalled',
            'handleLastUsedMessage',
            'handlePinMessage',
            'hasCredentialsForPage',
            'keyMatchesHost',
            'logout',
            'mainLoaded',
            'renewToken',
            'resetDefaultSubpathIfUnchecked',
            'saveCredentials',
            'saveSecretToVault',
            'secretList',
            'setLastUsedId',
            'storePath',
            'tokenGrabberClick',
            'unlockForConfiguredTime',
            'vaultServerAddress',
            'vaultToken',
          ].map((name) => [name, 'readonly'])
        ),
      },
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  prettier,
]
