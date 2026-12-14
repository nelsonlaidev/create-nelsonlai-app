import type { Feature } from '@/core/feature-resolver'

export const knip: Feature = {
  name: 'knip',
  description: 'Find unused files, exports, and dependencies',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  devDependencies: { knip: 'latest' },
  additionalPackages: (framework, selected, monorepo) =>
    monorepo && framework === 'nextjs' && selected.includes('varlock')
      ? { devDependencies: { varlock: 'latest' } }
      : undefined,
  scripts: { knip: 'knip' },
}
