import type { Feature } from '@/core/feature-resolver'

export const agents: Feature = {
  name: 'agents',
  description: 'Generate an AGENTS.md code style guide',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
}
