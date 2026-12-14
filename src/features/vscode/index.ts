import type { Feature } from '@/core/feature-resolver'

export const vscode: Feature = {
  name: 'vscode',
  description: 'Configure VS Code and recommend extensions for the selected tools',
  scope: 'root',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
}
