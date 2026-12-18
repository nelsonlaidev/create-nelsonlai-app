import type { Feature } from '@/core/feature-resolver'

export const varlock: Feature = {
  name: 'varlock',
  vscodeExtension: 'varlock.env-spec-language',
  description: 'Validate environment variables against a schema',
  scope: 'app',
  frameworks: ['nextjs', 'tanstack-start'],
  runtimes: ['nitro'],
  checked: true,
  dependencies: { varlock: 'latest' },
  additionalPackages: (framework) => {
    switch (framework) {
      case 'nextjs': {
        return { dependencies: { '@varlock/nextjs-integration': 'latest' } }
      }
      case 'tanstack-start': {
        return { devDependencies: { '@varlock/vite-integration': 'latest' } }
      }
    }
  },
  scripts: { 'env:check': 'varlock load', 'env:generate': 'varlock codegen' },
  monorepoRootScripts: { 'env:check': 'turbo run env:check', 'env:generate': 'turbo run env:generate' },
}
