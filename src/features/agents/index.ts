import type { Feature } from '@/core/feature-resolver'

export const agents: Feature = {
  name: 'agents',
  description: 'Generate an AGENTS.md code style guide',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
}
