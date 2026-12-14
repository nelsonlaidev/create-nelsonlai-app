import type { Feature } from '@/core/feature-resolver'

export const oxlint: Feature = {
  name: 'oxlint',
  vscodeExtension: 'oxc.oxc-vscode',
  description: 'Lint JavaScript and TypeScript',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  packageType: 'module',
  devDependencies: {
    '@eslint-react/eslint-plugin': 'latest',
    '@nelsonlaidev/oxlint-config': 'latest',
    'eslint-plugin-react-hooks': 'latest',
    oxlint: 'latest',
    'oxlint-tsgolint': 'latest',
  },
  additionalPackages: (_framework, selected) =>
    selected.includes('tailwindcss')
      ? { devDependencies: { 'eslint-plugin-better-tailwindcss': 'latest' } }
      : undefined,
  scripts: { lint: 'oxlint', 'lint:fix': 'oxlint --fix' },
  preCommit: {
    glob: '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}',
    run: 'pnpm oxlint {staged_files}',
  },
}
