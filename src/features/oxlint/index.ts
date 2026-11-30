import type { Feature } from '@/core/feature-resolver'

export const oxlint: Feature = {
  name: 'oxlint',
  vscodeExtension: 'oxc.oxc-vscode',
  description: 'Lint JavaScript and TypeScript',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  packageType: 'module',
  devDependencies: {
    '@eslint-react/eslint-plugin': '5.30.7',
    '@nelsonlaidev/oxlint-config': '1.3.1',
    'eslint-plugin-react-hooks': '7.1.1',
    oxlint: '1.95.0',
    'oxlint-tsgolint': '7.0.2009',
  },
  additionalPackages: (_framework, selected) =>
    selected.includes('tailwindcss')
      ? { devDependencies: { 'eslint-plugin-better-tailwindcss': '4.11.0' } }
      : undefined,
  scripts: { lint: 'oxlint', 'lint:fix': 'oxlint --fix' },
  preCommit: {
    glob: '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}',
    run: 'pnpm oxlint {staged_files}',
  },
}
