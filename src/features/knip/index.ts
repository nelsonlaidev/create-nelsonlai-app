import type { Feature } from '@/core/feature-resolver'

export const knip: Feature = {
  name: 'knip',
  description: 'Find unused files, exports, and dependencies',
  scope: 'root',
  checked: true,
  devDependencies: { knip: 'latest' },
  scripts: { knip: 'knip' },
}
