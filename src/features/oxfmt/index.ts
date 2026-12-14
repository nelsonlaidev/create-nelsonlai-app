import type { Feature } from '@/core/feature-resolver'

export const oxfmt: Feature = {
  name: 'oxfmt',
  vscodeExtension: 'oxc.oxc-vscode',
  description: 'Format source files',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  packageType: 'module',
  devDependencies: { '@nelsonlaidev/oxfmt-config': 'latest', oxfmt: 'latest' },
  scripts: { format: 'oxfmt', 'format:check': 'oxfmt --check' },
  preCommit: {
    glob: '**/*',
    run: 'pnpm oxfmt --check --no-error-on-unmatched-pattern {staged_files}',
  },
}
