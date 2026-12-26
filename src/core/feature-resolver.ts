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

export type Feature = {
  name: string
  description: string
  scope: 'root' | 'app'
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

export function resolveFeatures(names: string[], monorepo = false): Feature[] {
  return [...new Set(names)].map((name) => {
    const feature = features.find((item) => item.name === name)
    if (!feature) throw new Error(`Unknown feature: ${name}`)
    const conflict = feature.conflicts?.find((other) => names.includes(other))
    if (conflict) throw new Error(`${name} conflicts with ${conflict}.`)
    const devDependencies = feature.additionalDevDependencies?.(names, monorepo)
    if (!devDependencies) return feature
    return { ...feature, devDependencies: { ...feature.devDependencies, ...devDependencies } }
  })
}
