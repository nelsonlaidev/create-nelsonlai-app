import type { ActionType, NodePlopAPI } from 'plop'
import type { SetupCommand, SetupStep } from '@/actions/setup-commands'
import type { ProjectAnswers } from '@/prompts/project'

import { configureWorkspace, formatWorkspaceFile } from '@/actions/configure-workspace'
import { mergeMonorepoPackageJsons, mergePackageJson } from '@/actions/merge-package-json'
import { formatSetupCommands, runSetupCommands } from '@/actions/setup-commands'
import { defaultTanstackStartRuntime, resolveFeatures } from '@/core/feature-resolver'
import { writeProjectFiles } from '@/core/project-directory'
import { tailwindStylesheets } from '@/features/tailwindcss'
import { defaultScope, normalizeScope, projectPrompts } from '@/prompts/project'

const importCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
const importSortCharMap: Record<string, string> = { '.': '_', '/': '-', _: '.', '-': '/' }

function normalizeImportSource(source: string) {
  return source.replaceAll(/[./_-]/g, (char) => importSortCharMap[char] ?? char)
}

function importSortCompare(a: string, b: string) {
  const primary = importCollator.compare(normalizeImportSource(a), normalizeImportSource(b))
  if (primary !== 0) return primary
  if (a < b) return -1
  return a > b ? 1 : 0
}

function normalizeWorkerName(input: string) {
  const joined = input
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')
    .slice(0, 63)
  let end = joined.length
  while (end > 0 && joined[end - 1] === '-') end -= 1
  return joined.slice(0, end) || 'app'
}

function registerProject(plop: NodePlopAPI) {
  const base = plop.getDestBasePath()
  plop.setGenerator('project', {
    description: 'Create a Next.js or TanStack Start project',
    prompts: projectPrompts(base),
    actions(answers) {
      if (!answers) throw new Error('Missing project answers.')
      const {
        name,
        destination,
        framework,
        runtime: rawRuntime,
        monorepo,
        scope: rawScope,
        styling,
        features,
        git,
        install,
        staging,
      } = answers as ProjectAnswers & {
        name: string
        destination: string
        staging: string
      }
      const runtime = framework === 'tanstack-start' ? (rawRuntime ?? defaultTanstackStartRuntime) : undefined
      const nitro = runtime === 'nitro'
      const cloudflare = runtime === 'cloudflare'
      const workerName = cloudflare ? normalizeWorkerName(name) : ''
      const cloudflareCompatibilityDate = cloudflare ? new Date().toISOString().slice(0, 10) : ''
      const scope = monorepo ? normalizeScope(rawScope ?? defaultScope) : ''
      const selected = resolveFeatures(
        framework,
        styling === 'none' ? features : [...features, styling],
        monorepo,
        runtime,
      )
      const tools = new Set(selected.map((feature) => feature.name))
      const hasEnvFiles = tools.has('varlock') || cloudflare
      const vscodeExtensions = [...new Set(selected.flatMap((feature) => feature.vscodeExtension ?? []))].toSorted()
      const tailwindcss = tools.has('tailwindcss')
      const pandacss = tools.has('pandacss')
      const hasRootTsFiles = tools.has('oxlint') || tools.has('oxfmt') || tools.has('knip')
      const rawScopeWord = scope.slice(1)
      const scopeWord = monorepo && rawScopeWord !== 'repo' && rawScopeWord !== name ? rawScopeWord : ''
      const uiImportBeforeTanstack = monorepo
        ? importSortCompare(`${scope}/ui/components/counter`, '@tanstack/react-router') < 0
        : false
      const actions: ActionType[] = [`Creating ${name} with ${framework}${monorepo ? ' (monorepo)' : ''}...`]

      const rootDestination = '{{{staging}}}'
      const appDestination = monorepo ? '{{{staging}}}/apps/web' : '{{{staging}}}'
      const templateEntries: Array<{ folder: string; destination: string }> = [
        { folder: 'frameworks/shared', destination: rootDestination },
        { folder: `frameworks/${framework}/root`, destination: rootDestination },
        { folder: `frameworks/${framework}`, destination: appDestination },
      ]
      if (cloudflare) {
        templateEntries.push({ folder: 'frameworks/tanstack-start/cloudflare', destination: appDestination })
      }
      if (monorepo) {
        templateEntries.push({ folder: 'monorepo', destination: rootDestination })
        if (hasRootTsFiles) templateEntries.push({ folder: 'monorepo/tsconfig', destination: rootDestination })
        if (tailwindcss) templateEntries.push({ folder: 'monorepo/tailwindcss', destination: rootDestination })
        if (tools.has('varlock')) templateEntries.push({ folder: 'monorepo/varlock', destination: rootDestination })
      }
      for (const feature of selected) {
        templateEntries.push({
          folder: `features/${feature.name}`,
          destination: feature.scope === 'app' ? appDestination : rootDestination,
        })
        if (framework === 'nextjs' && (feature.name === 'tailwindcss' || feature.name === 'pandacss')) {
          templateEntries.push({ folder: `features/${feature.name}/nextjs`, destination: appDestination })
        }
      }

      for (const { folder, destination: targetDestination } of templateEntries) {
        const templateBase = `../src/${folder}/templates`
        actions.push({
          type: 'addMany',
          base: templateBase,
          templateFiles: `${templateBase}/**/*.hbs`,
          destination: targetDestination,
          globOptions: { dot: true },
          data: {
            checks: selected.filter((feature) => feature.preCommit),
            monorepo,
            scope,
            scopeWord,
            hasRootTsFiles,
            uiImportBeforeTanstack,
            nextjs: framework === 'nextjs',
            tanstackStart: framework === 'tanstack-start',
            nitro,
            cloudflare,
            workerName,
            cloudflareCompatibilityDate,
            oxlint: tools.has('oxlint'),
            oxfmt: tools.has('oxfmt'),
            cspell: tools.has('cspell'),
            knip: tools.has('knip'),
            varlock: tools.has('varlock'),
            hasEnvFiles,
            lefthook: tools.has('lefthook'),
            reactCompiler: tools.has('react-compiler'),
            githubActions: tools.has('github-actions'),
            vscode: tools.has('vscode'),
            vscodeExtensions,
            tailwindcss,
            pandacss,
            hasStyles: tailwindcss || pandacss,
            tailwindStylesheet: tailwindStylesheets[framework],
          },
        })
      }
      actions.push(async () => {
        const manifestOptions = cloudflare ? { nodeEngine: '>=24.22.0' } : undefined
        if (monorepo) {
          const { web, catalog } = await mergeMonorepoPackageJsons(staging, selected, manifestOptions)
          await configureWorkspace(staging, web.dependencies?.['@varlock/nextjs-integration'], catalog)
        } else {
          const manifest = await mergePackageJson(staging, selected, manifestOptions)
          await configureWorkspace(staging, manifest.dependencies?.['@varlock/nextjs-integration'])
        }
        writeProjectFiles(staging, destination)
        return 'Project files created'
      })
      const pnpmCommands: SetupCommand[] = [['pnpm', 'install']]
      if (tools.has('varlock')) pnpmCommands.push(['pnpm', 'run', 'env:generate'])
      if (framework === 'tanstack-start') pnpmCommands.push(['pnpm', 'build'])
      if (framework === 'nextjs') {
        pnpmCommands.push(
          monorepo
            ? ['pnpm', '--filter', `${scope}/web`, 'exec', 'next', 'typegen']
            : ['pnpm', 'exec', 'next', 'typegen'],
        )
      }
      if (tools.has('oxfmt')) pnpmCommands.push(['pnpm', 'run', 'format'])
      if (git && tools.has('lefthook')) pnpmCommands.push(['pnpm', 'run', 'hooks:install'])

      const commands: SetupStep[] = []
      if (git) commands.push(['git', 'init', '--quiet'])
      if (install) {
        actions.push('Installing dependencies with pnpm...')
        const [installCommand, ...postInstallCommands] = pnpmCommands
        if (installCommand) commands.push(installCommand)
        commands.push(async () => formatWorkspaceFile(destination), ...postInstallCommands)
      }
      if (git) {
        commands.push(['git', 'add', '--all'], ['git', 'commit', '--quiet', '-m', 'chore: initial commit'])
      }
      if (commands.length > 0) actions.push(async () => runSetupCommands(destination, commands))

      const steps = formatSetupCommands(destination, [...(install ? [] : pnpmCommands), ['pnpm', 'dev']])
      actions.push(`\nCreated ${name} in ${destination}.\n\n${steps}`)
      return actions
    },
  })
}

export default registerProject
