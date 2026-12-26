import type { Feature } from '@/core/feature-resolver'

export const pandacss: Feature = {
  name: 'pandacss',
  description: 'Style the app with Panda CSS',
  scope: 'app',
  checked: false,
  conflicts: ['tailwindcss'],
  scripts: { prepare: 'panda codegen' },
  devDependencies: {
    '@pandacss/dev': 'latest',
    '@pandacss/preset-base': 'latest',
    '@pandacss/preset-panda': 'latest',
    '@pandacss/vite': 'latest',
  },
}
