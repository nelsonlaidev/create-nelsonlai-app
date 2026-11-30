#!/usr/bin/env node
import type { ProjectAnswers } from '@/prompts/project'

import { existsSync } from 'node:fs'
import { mkdir, mkdtempDisposable } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { Command } from 'commander'
import nodePlop from 'node-plop'

import { defaultFeatureNames, features, frameworks } from '@/core/feature-resolver'

const featureChoices = features.map(({ name }) => name)
const program = new Command('create-nelsonlai-app')
  .description('Scaffold a Next.js or TanStack Start project.')
  .argument('[project-directory]', 'Path to the project directory')
  .option('--framework <name>', `Project framework: ${frameworks.join(' or ')}`)
  .option('--features <list>', `Comma-separated features, or "" for none. Choices: ${featureChoices.join(', ')}`)
  .option('--git', 'Initialize a Git repository and create the initial commit')
  .option('--no-git', 'Skip Git initialization')
  .option('--install', 'Install dependencies with pnpm and run tool setup')
  .option('--no-install', 'Skip installation and print the setup commands')
  .parse()

const options = program.opts<{
  framework?: string
  features?: string
  git?: boolean
  install?: boolean
}>()

try {
  const directory = process.cwd()
  const plop = await nodePlop(path.join(import.meta.dirname, 'plopfile.js'), {
    destBasePath: directory,
    force: false,
  })
  const generator = plop.getGenerator('project')
  const answers = (await generator.runPrompts([
    program.args[0] ?? '_',
    options.framework ?? '_',
    options.features ?? (process.stdin.isTTY ? '_' : defaultFeatureNames.join(',')),
    options.git?.toString() ?? '_',
    options.install?.toString() ?? '_',
  ])) as ProjectAnswers
  const destination = path.resolve(directory, answers.projectDirectory)
  const stagingParent = existsSync(destination) ? tmpdir() : path.dirname(destination)
  await mkdir(stagingParent, { recursive: true })
  await using staging = await mkdtempDisposable(path.join(stagingParent, '.create-nelsonlai-app-'))
  const { failures } = await generator.runActions(
    { ...answers, name: path.basename(destination), destination, staging: path.join(staging.path, 'project') },
    { onComment: console.log },
  )
  const [failure] = failures
  if (failure) throw new Error(failure.error || failure.message)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
