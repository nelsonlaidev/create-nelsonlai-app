import type { ActionType, NodePlopAPI } from 'plop'
import type { ProjectAnswers } from '@/prompts/project'

import { execa } from 'execa'

import { formatSetupCommands, installDependencies } from '@/actions/install-dependencies'
import { mergePackageJson } from '@/actions/merge-package-json'
import { resolveFeatures } from '@/core/feature-resolver'
import { writeProjectFiles } from '@/core/project-directory'
import { configureLefthook } from '@/features/lefthook'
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
        await mergePackageJson(staging, selected)
        if (tools.has('lefthook')) await configureLefthook(staging)
        writeProjectFiles(staging, destination)
        return 'Project files created'
      })
      if (git) {
        actions.push(async () => {
          await execa('git', ['init', '--quiet'], { cwd: destination })
          return 'Git initialized'
        })
      }
      const commands = [['install']]
      if (tools.has('varlock')) commands.push(['run', 'env:generate'])
      if (framework === 'tanstack-start') commands.push(['build'])
      if (framework === 'nextjs') commands.push(['exec', 'next', 'typegen'])
      if (tools.has('oxfmt')) commands.push(['run', 'format'])
      if (git && tools.has('lefthook')) commands.push(['run', 'hooks:install'])
      if (install) {
        actions.push('Installing dependencies with pnpm...', async () => installDependencies(destination, commands))
      }
      const steps = formatSetupCommands(destination, [...(install ? [] : commands), ['dev']])
      actions.push(`\nCreated ${name} in ${destination}.\n\n${steps}`)
      return actions
    },
  })
}

export default registerProject
