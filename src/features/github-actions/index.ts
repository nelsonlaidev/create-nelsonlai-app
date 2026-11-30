import type { Feature } from '@/core/feature-resolver'

export const githubActions: Feature = {
  name: 'github-actions',
  description: 'Build and run the selected checks on GitHub Actions',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
}
