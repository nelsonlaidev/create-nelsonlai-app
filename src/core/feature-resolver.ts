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

export type Feature = {
  name: string
  description: string
  scope: 'root' | 'app'
  checked: boolean
  packageType?: 'module'
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  additionalDevDependencies?: (monorepo: boolean) => Record<string, string> | undefined
  scripts?: Record<string, string>
  monorepoRootScripts?: Record<string, string>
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

export function resolveFeatures(names: string[], monorepo = false): Feature[] {
  return [...new Set(names)].map((name) => {
    const feature = features.find((item) => item.name === name)
    if (!feature) throw new Error(`Unknown feature: ${name}`)
    const devDependencies = feature.additionalDevDependencies?.(monorepo)
    if (!devDependencies) return feature
    return { ...feature, devDependencies: { ...feature.devDependencies, ...devDependencies } }
  })
}
