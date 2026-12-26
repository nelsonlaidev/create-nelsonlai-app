import type { Feature } from '@/core/feature-resolver'

export const varlock: Feature = {
  name: 'varlock',
  vscodeExtension: 'varlock.env-spec-language',
  description: 'Validate environment variables against a schema',
  scope: 'app',
  runtimes: ['nitro'],
  checked: true,
  dependencies: { varlock: 'latest' },
  devDependencies: { '@varlock/vite-integration': 'latest' },
  scripts: { 'env:check': 'varlock load', 'env:generate': 'varlock codegen' },
  monorepoRootScripts: { 'env:check': 'turbo run env:check', 'env:generate': 'turbo run env:generate' },
}
