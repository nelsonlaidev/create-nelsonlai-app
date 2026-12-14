import type { Feature } from '@/core/feature-resolver'

export const lefthook: Feature = {
  name: 'lefthook',
  description: 'Run selected checks on staged files',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  devDependencies: { lefthook: 'latest' },
  scripts: { 'hooks:install': 'lefthook install' },
}
