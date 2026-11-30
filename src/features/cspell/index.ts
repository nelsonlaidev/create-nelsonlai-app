import type { Feature } from '@/core/feature-resolver'

export const cspell: Feature = {
  name: 'cspell',
  vscodeExtension: 'streetsidesoftware.code-spell-checker',
  description: 'Check spelling in source and documentation',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  devDependencies: { cspell: '10.6.0' },
  scripts: { spellcheck: 'cspell lint --no-progress' },
  preCommit: {
    glob: '**/*',
    run: 'pnpm cspell lint --no-progress --no-must-find-files --files {staged_files}',
  },
}
