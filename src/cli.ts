#!/usr/bin/env node
import type { ProjectAnswers } from '@/prompts/project'

import { existsSync } from 'node:fs'
import { mkdir, mkdtempDisposable } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { Command } from 'commander'
import nodePlop from 'node-plop'

import {
  defaultStyling,
  defaultTanstackStartRuntime,
  features,
  getDefaultFeatureNames,
  stylingChoices,
  tanstackStartRuntimes,
} from '@/core/feature-resolver'
import { defaultScope } from '@/prompts/project'

const styles = stylingChoices.map(({ value }) => value)
const featureChoices = features.map(({ name }) => name)
const program = new Command('create-nelsonlai-app')
  .description('Scaffold a TanStack Start project.')
  .argument('[project-directory]', 'Path to the project directory')
  .option(
    '--runtime <name>',
    `TanStack Start runtime: ${tanstackStartRuntimes.join(' or ')} (default: "${defaultTanstackStartRuntime}")`,
  )
  .option('--monorepo', 'Scaffold a pnpm and Turborepo monorepo with apps/web and packages/ui')
  .option('--no-monorepo', 'Scaffold a single-package project')
  .option('--scope <name>', `Workspace package scope for monorepos (default: "${defaultScope}")`)
  .option('--styling <name>', `Styling: ${styles.join(', ')} (default: "${defaultStyling}")`)
  .option('--features <list>', `Comma-separated features, or "" for none. Choices: ${featureChoices.join(', ')}`)
  .option('--git', 'Initialize a Git repository and create the initial commit')
  .option('--no-git', 'Skip Git initialization')
  .option('--install', 'Install dependencies with pnpm and run tool setup')
  .option('--no-install', 'Skip installation and print the setup commands')
  .parse()

const options = program.opts<{
  runtime?: string
  monorepo?: boolean
  scope?: string
  styling?: string
  features?: string
  git?: boolean
  install?: boolean
}>()

try {
  if (options.monorepo === false && options.scope !== undefined) {
    throw new Error('--scope cannot be used with --no-monorepo.')
  }

  const runtime = tanstackStartRuntimes.find((name) => name === options.runtime)
  if (options.runtime !== undefined && !runtime) {
    throw new Error(`Unknown runtime: ${options.runtime}. Choose ${tanstackStartRuntimes.join(' or ')}.`)
  }
  const runtimeBypass = runtime ?? (process.stdin.isTTY ? '_' : defaultTanstackStartRuntime)
  const monorepoOption = options.monorepo ?? (options.scope === undefined ? undefined : true)
  const monorepoBypass = monorepoOption?.toString() ?? (process.stdin.isTTY ? '_' : 'false')
  const scopeBypass = options.scope ?? (monorepoOption && !process.stdin.isTTY ? defaultScope : '_')

  const featuresBypass =
    options.features ??
    (process.stdin.isTTY ? '_' : getDefaultFeatureNames(runtime ?? defaultTanstackStartRuntime).join(','))

  if (options.styling !== undefined && !styles.includes(options.styling)) {
    throw new Error(`Unknown styling: ${options.styling}. Choose ${styles.join(', ')}.`)
  }
  const fallbackStyling = process.stdin.isTTY ? '_' : defaultStyling
  const stylingBypass = options.styling ?? (options.features === undefined ? fallbackStyling : 'none')

  const directory = process.cwd()
  const plop = await nodePlop(path.join(import.meta.dirname, 'plopfile.js'), {
    destBasePath: directory,
    force: false,
  })
  const generator = plop.getGenerator('project')
  if (scopeBypass !== '_' && Array.isArray(generator.prompts)) {
    const scopePrompt = generator.prompts.find((prompt) => prompt.name === 'scope')
    if (scopePrompt) scopePrompt.when = true
  }
  const answers = (await generator.runPrompts([
    program.args[0] ?? '_',
    runtimeBypass,
    monorepoBypass,
    scopeBypass,
    stylingBypass,
    featuresBypass,
    options.git?.toString() ?? '_',
    options.install?.toString() ?? '_',
  ])) as ProjectAnswers
  if (options.styling === 'none') {
    const conflict = answers.features.find((name) => styles.includes(name))
    if (conflict) throw new Error(`${conflict} conflicts with --styling none.`)
  }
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
