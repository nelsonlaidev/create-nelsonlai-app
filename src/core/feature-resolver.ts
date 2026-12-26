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

export const tanstackStartRuntimes = ['nitro', 'cloudflare'] as const
export type TanstackStartRuntime = (typeof tanstackStartRuntimes)[number]
export const defaultTanstackStartRuntime: TanstackStartRuntime = 'nitro'

export type Feature = {
  name: string
  description: string
  scope: 'root' | 'app'
  runtimes?: readonly TanstackStartRuntime[]
  checked: boolean
  packageType?: 'module'
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  additionalDevDependencies?: (selected: readonly string[], monorepo: boolean) => Record<string, string> | undefined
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

export function isFeatureSupported(feature: Feature, runtime?: TanstackStartRuntime): boolean {
  return !runtime || !feature.runtimes || feature.runtimes.includes(runtime)
}

export function getDefaultFeatureNames(runtime: TanstackStartRuntime): string[] {
  return features.filter((feature) => feature.checked && isFeatureSupported(feature, runtime)).map(({ name }) => name)
}

export function resolveFeatures(
  names: string[],
  monorepo = false,
  runtime: TanstackStartRuntime = defaultTanstackStartRuntime,
): Feature[] {
  if (!tanstackStartRuntimes.includes(runtime)) throw new Error(`Unknown runtime: ${runtime}`)

  return [...new Set(names)].map((name) => {
    const feature = features.find((item) => item.name === name)
    if (!feature) throw new Error(`Unknown feature: ${name}`)
    if (!isFeatureSupported(feature, runtime)) {
      throw new Error(`${name} is not supported with the ${runtime} runtime.`)
    }
    const conflict = feature.conflicts?.find((other) => names.includes(other))
    if (conflict) throw new Error(`${name} conflicts with ${conflict}.`)
    const devDependencies = feature.additionalDevDependencies?.(names, monorepo)
    if (!devDependencies) return feature
    return { ...feature, devDependencies: { ...feature.devDependencies, ...devDependencies } }
  })
}
