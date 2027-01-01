import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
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
    files: [
      'src/app/providers/AuthProvider.tsx',
      'src/features/admin/components/CatalogManager.tsx',
      'src/features/home/pages/HomePage.tsx',
      'src/features/products/pages/ProductDetailPage.tsx',
      'src/features/products/pages/ProductsPage.tsx',
    ],
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
  {
    files: [
      'src/app/providers/AuthProvider.tsx',
      'src/features/products/pages/ProductDetailPage.tsx',
      'src/shared/i18n/provider.tsx',
    ],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
