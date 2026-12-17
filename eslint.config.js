import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

const nodeToolsForCiWrittenAsMjsNotTypeScript = {
  extends: [js.configs.recommended],
  files: ['scripts/**/*.mjs'],
  languageOptions: {
    ecmaVersion: 2022,
    globals: globals.node,
  },
}

const mediaScriptsWhosePageEvaluateRunsInBrowser = {
  files: ['scripts/media/**/*.mjs'],
  languageOptions: {
    globals: { ...globals.node, ...globals.browser },
  },
}

const browserScriptsEmbeddedAsRawTextIntoExportedFiles = {
  extends: [js.configs.recommended],
  files: ['src/**/*.js'],
  languageOptions: {
    ecmaVersion: 2020,
    sourceType: 'script',
    globals: globals.browser,
  },
}

const tauriApiOnlyInsidePlatformLayerSoIsTauriIsDecidedInOnePlace = {
  files: ['src/**/*.{ts,tsx}'],
  ignores: ['src/platform/**'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['@tauri-apps/*'],
            message: 'Tauri の API は src/platform/ からだけ使う（AGENTS.md「アーキテクチャの約束」13）。要るものは platform に足して、そこから呼ぶ',
          },
        ],
      },
    ],
  },
}

export default tseslint.config(
  { ignores: ['dist', 'src-tauri/target', 'src-tauri/gen'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  nodeToolsForCiWrittenAsMjsNotTypeScript,
  mediaScriptsWhosePageEvaluateRunsInBrowser,
  browserScriptsEmbeddedAsRawTextIntoExportedFiles,
  tauriApiOnlyInsidePlatformLayerSoIsTauriIsDecidedInOnePlace,
)
