import type { ActionType, NodePlopAPI } from 'plop'
import type { SetupCommand } from '@/actions/setup-commands'
import type { ProjectAnswers } from '@/prompts/project'

import { configureWorkspace } from '@/actions/configure-workspace'
import { mergePackageJson } from '@/actions/merge-package-json'
import { formatSetupCommands, runSetupCommands } from '@/actions/setup-commands'
import { resolveFeatures } from '@/core/feature-resolver'
import { writeProjectFiles } from '@/core/project-directory'
import { tailwindStylesheets } from '@/features/tailwindcss'
import { projectPrompts } from '@/prompts/project'

function registerProject(plop: NodePlopAPI) {
  const base = plop.getDestBasePath()
  plop.setGenerator('project', {
    description: 'Create a Next.js or TanStack Start project',
    prompts: projectPrompts(base),
    actions(answers) {
      if (!answers) throw new Error('Missing project answers.')
      const { name, destination, framework, features, git, install, staging } = answers as ProjectAnswers & {
        name: string
        destination: string
        staging: string
      }
      const selected = resolveFeatures(framework, features)
      const tools = new Set(selected.map((feature) => feature.name))
      const vscodeExtensions = [...new Set(selected.flatMap((feature) => feature.vscodeExtension ?? []))].toSorted()
      const tailwindcss = tools.has('tailwindcss')
      const actions: ActionType[] = [`Creating ${name} with ${framework}...`]
      const templateFolders = [`frameworks/${framework}`, ...selected.map(({ name }) => `features/${name}`)]
      if (framework === 'nextjs' && tailwindcss) templateFolders.push('features/tailwindcss/nextjs')
      for (const folder of templateFolders) {
        const templateBase = `../src/${folder}/templates`
        actions.push({
          type: 'addMany',
          base: templateBase,
          templateFiles: `${templateBase}/**/*.hbs`,
          destination: '{{{staging}}}',
          globOptions: { dot: true },
          data: {
            checks: selected.filter((feature) => feature.preCommit),
            nextjs: framework === 'nextjs',
            tanstackStart: framework === 'tanstack-start',
            oxlint: tools.has('oxlint'),
            oxfmt: tools.has('oxfmt'),
            cspell: tools.has('cspell'),
            knip: tools.has('knip'),
            varlock: tools.has('varlock'),
            lefthook: tools.has('lefthook'),
            reactCompiler: tools.has('react-compiler'),
            githubActions: tools.has('github-actions'),
            vscode: tools.has('vscode'),
            vscodeExtensions,
            tailwindcss,
            tailwindStylesheet: tailwindStylesheets[framework],
          },
        })
      }
      actions.push(async () => {
        const manifest = await mergePackageJson(staging, selected)
        await configureWorkspace(staging, tools.has('lefthook'), manifest.dependencies?.['@varlock/nextjs-integration'])
        writeProjectFiles(staging, destination)
        return 'Project files created'
      })
      const pnpmCommands: SetupCommand[] = [['pnpm', 'install']]
      if (tools.has('varlock')) pnpmCommands.push(['pnpm', 'run', 'env:generate'])
      if (framework === 'tanstack-start') pnpmCommands.push(['pnpm', 'build'])
      if (framework === 'nextjs') pnpmCommands.push(['pnpm', 'exec', 'next', 'typegen'])
      if (tools.has('oxfmt')) pnpmCommands.push(['pnpm', 'run', 'format'])
      if (git && tools.has('lefthook')) pnpmCommands.push(['pnpm', 'run', 'hooks:install'])

      const commands: SetupCommand[] = []
      if (git) commands.push(['git', 'init', '--quiet'])
      if (install) {
        actions.push('Installing dependencies with pnpm...')
        commands.push(...pnpmCommands)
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
