import { agents } from '@/features/agents'
import { cspell } from '@/features/cspell'
import { dependabot } from '@/features/dependabot'
import { githubActions } from '@/features/github-actions'
import { knip } from '@/features/knip'
import { lefthook } from '@/features/lefthook'
import { oxfmt } from '@/features/oxfmt'
import { oxlint } from '@/features/oxlint'
import { reactCompiler } from '@/features/react-compiler'
import { tailwindcss } from '@/features/tailwindcss'
import { varlock } from '@/features/varlock'
import { vscode } from '@/features/vscode'

export const frameworks = ['nextjs', 'tanstack-start'] as const
export type Framework = (typeof frameworks)[number]

export type Feature = {
  name: string
  description: string
  scope: 'root' | 'app'
  frameworks: readonly Framework[]
  checked: boolean
  packageType?: 'module'
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  additionalPackages?: (
    framework: Framework,
    selected: readonly string[],
    monorepo: boolean,
  ) => Pick<Feature, 'dependencies' | 'devDependencies'> | undefined
  scripts?: Record<string, string>
  monorepoRootScripts?: Record<string, string>
  conflicts?: readonly string[]
  preCommit?: { glob: string; run: string }
  vscodeExtension?: string
}

export const features: Feature[] = [
  oxlint,
  oxfmt,
  cspell,
  knip,
  varlock,
  lefthook,
  agents,
  tailwindcss,
  reactCompiler,
  githubActions,
  dependabot,
  vscode,
]

export const defaultFeatureNames = features.filter(({ checked }) => checked).map(({ name }) => name)

export function resolveFeatures(framework: Framework, names: string[], monorepo = false): Feature[] {
  if (!frameworks.includes(framework)) throw new Error(`Unknown framework: ${framework}`)
  return [...new Set(names)].map((name) => {
    const feature = features.find((item) => item.name === name)
    if (!feature) throw new Error(`Unknown feature: ${name}`)
    if (!feature.frameworks.includes(framework)) throw new Error(`${name} does not support ${framework}.`)
    const conflict = feature.conflicts?.find((other) => names.includes(other))
    if (conflict) throw new Error(`${name} conflicts with ${conflict}.`)
    const packages = feature.additionalPackages?.(framework, names, monorepo)
    if (!packages) return feature
    return {
      ...feature,
      dependencies: { ...feature.dependencies, ...packages.dependencies },
      devDependencies: { ...feature.devDependencies, ...packages.devDependencies },
    }
  })
}
