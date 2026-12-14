import type { Feature } from '@/core/feature-resolver'

export const knip: Feature = {
  name: 'knip',
  description: 'Find unused files, exports, and dependencies',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  devDependencies: { knip: 'latest' },
  scripts: { knip: 'knip' },
}
