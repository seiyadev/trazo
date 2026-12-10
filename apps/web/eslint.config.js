import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'public', 'dev-dist', 'test-results', 'playwright-report']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    // Único punto de migración: solo estos dos archivos pueden importar Excalidraw.
    // La próxima versión upstream renombra APIs (excalidrawAPI → onExcalidrawAPI,
    // exportTo* → exportScene, …); mantener los imports aquí limita el alcance del cambio.
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts'],
    ignores: ['src/lib/excalidraw/adapter.ts', 'src/lib/excalidraw/types.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@excalidraw/excalidraw', '@excalidraw/excalidraw/*'],
              message:
                'Importa Excalidraw solo desde src/lib/excalidraw/adapter.ts (o sus tipos desde src/lib/excalidraw/types.ts).',
            },
          ],
        },
      ],
    },
  },
  {
    // El texto de interfaz vive en src/i18n (es-MX, en-US): un literal en JSX quedaría sin traducir.
    files: ['src/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXText[value=/\\p{L}{2,}/u]',
          message: 'Texto de interfaz sin traducir: muévelo a src/i18n/messages y usa useT().',
        },
        {
          selector:
            'JSXAttribute[name.name=/^(aria-label|aria-description|title|placeholder|alt)$/] > Literal[value=/\\p{L}{2,}/u]',
          message: 'Atributo accesible sin traducir: muévelo a src/i18n/messages y usa useT().',
        },
      ],
    },
  },
  {
    // Los wrappers estilo shadcn exportan variantes junto a los componentes.
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
