import type { Feature } from '@/core/feature-resolver'

export const dependabot: Feature = {
  name: 'dependabot',
  description: 'Group weekly dependency updates with Dependabot',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: false,
}
