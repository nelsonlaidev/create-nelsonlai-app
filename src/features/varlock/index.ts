import type { Feature } from '@/core/feature-resolver'

export const varlock: Feature = {
  name: 'varlock',
  vscodeExtension: 'varlock.env-spec-language',
  description: 'Validate environment variables against a schema',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  dependencies: { varlock: '1.25.0' },
  additionalPackages: (framework) => {
    switch (framework) {
      case 'nextjs': {
        return { dependencies: { '@varlock/nextjs-integration': '2.0.1' } }
      }
      case 'tanstack-start': {
        return { devDependencies: { '@varlock/vite-integration': '1.5.6' } }
      }
    }
  },
  scripts: { 'env:check': 'varlock load', 'env:generate': 'varlock codegen' },
}
