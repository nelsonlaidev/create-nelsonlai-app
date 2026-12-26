import { agents } from '@/features/agents'
import { cspell } from '@/features/cspell'
import { dependabot } from '@/features/dependabot'
import { githubActions } from '@/features/github-actions'
import { knip } from '@/features/knip'
import { lefthook } from '@/features/lefthook'
import { oxfmt } from '@/features/oxfmt'
import { oxlint } from '@/features/oxlint'
import { pandacss } from '@/features/pandacss'
import { reactCompiler } from '@/features/react-compiler'
import { tailwindcss } from '@/features/tailwindcss'
import { varlock } from '@/features/varlock'
import { vscode } from '@/features/vscode'

export const frameworks = ['nextjs', 'tanstack-start'] as const
export type Framework = (typeof frameworks)[number]

export const tanstackStartRuntimes = ['nitro', 'cloudflare'] as const
export type TanstackStartRuntime = (typeof tanstackStartRuntimes)[number]
export const defaultTanstackStartRuntime: TanstackStartRuntime = 'nitro'

export type Feature = {
  name: string
  description: string
  scope: 'root' | 'app'
  frameworks: readonly Framework[]
  runtimes?: readonly TanstackStartRuntime[]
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
  pandacss,
]

export const defaultStyling = pandacss.name
export const stylingChoices = [
  { name: 'Panda CSS', value: pandacss.name },
  { name: 'Tailwind CSS', value: tailwindcss.name },
  { name: 'None', value: 'none' },
]

export function isFeatureSupported(feature: Feature, framework?: Framework, runtime?: TanstackStartRuntime): boolean {
  if (framework && !feature.frameworks.includes(framework)) return false
  if (runtime && feature.runtimes && !feature.runtimes.includes(runtime)) return false
  return true
}

export function getDefaultFeatureNames(framework?: Framework, runtime?: TanstackStartRuntime): string[] {
  return features
    .filter((feature) => feature.checked && isFeatureSupported(feature, framework, runtime))
    .map(({ name }) => name)
}

export function resolveFeatures(
  framework: Framework,
  names: string[],
  monorepo = false,
  runtime?: TanstackStartRuntime,
): Feature[] {
  if (!frameworks.includes(framework)) throw new Error(`Unknown framework: ${framework}`)
  if (runtime !== undefined) {
    if (framework !== 'tanstack-start') {
      throw new Error('Runtime selection is only supported for tanstack-start.')
    }
    if (!tanstackStartRuntimes.includes(runtime)) {
      throw new Error(`Unknown runtime: ${runtime}`)
    }
  }
  return [...new Set(names)].map((name) => {
    const feature = features.find((item) => item.name === name)
    if (!feature) throw new Error(`Unknown feature: ${name}`)
    if (!feature.frameworks.includes(framework)) throw new Error(`${name} does not support ${framework}.`)
    if (runtime && feature.runtimes && !feature.runtimes.includes(runtime)) {
      throw new Error(`${name} does not support ${framework} with the ${runtime} runtime.`)
    }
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
