import type { PlopGeneratorConfig } from 'plop'

import { defaultStyling, features, stylingChoices } from '@/core/feature-resolver'
import { validateProjectDirectory } from '@/core/project-directory'

export const defaultScope = '@repo'

const npmScopePattern = /^[a-z0-9][a-z0-9._-]*$/

function stripScopeAffixes(input: string): string {
  return input.trim().replace(/^@/, '').replace(/\/$/, '')
}

export function normalizeScope(input: string): string {
  return `@${stripScopeAffixes(input)}`
}

export function validateScope(input: string): true | string {
  const cleaned = stripScopeAffixes(input)
  if (!cleaned || cleaned.length > 214 - 5 || !npmScopePattern.test(cleaned)) {
    return 'Use a lowercase npm scope name such as "@repo".'
  }
  return true
}

export type ProjectAnswers = {
  projectDirectory: string
  monorepo: boolean
  scope?: string
  styling: string
  features: string[]
  git: boolean
  install: boolean
}

const allChoices = features.map(({ name, description, checked }) => ({
  name: `${name} — ${description}`,
  value: name,
  checked,
}))

function bypassFeaturePrompt(input: string): string[] {
  if (input === '') return []
  const tokens = input.split(',')
  const selected: string[] = []
  const unmatched: string[] = []

  for (const token of tokens) {
    const normalized = token.toLowerCase()
    const match = allChoices.find(
      (choice, index) =>
        choice.value.toLowerCase() === normalized ||
        choice.name.toLowerCase() === normalized ||
        index.toString() === normalized,
    )
    if (match) {
      selected.push(match.value)
    } else {
      unmatched.push(token)
    }
  }

  if (unmatched.length > 0) {
    throw new Error(`no match for "${unmatched.join('", "')}"`)
  }
  return selected
}

type ProjectPrompt = Extract<PlopGeneratorConfig['prompts'], unknown[]>[number]

type FeatureCheckboxPrompt = ProjectPrompt & {
  bypass: (input: string) => string[]
}

const featuresPrompt: FeatureCheckboxPrompt = {
  type: 'checkbox',
  name: 'features',
  message: 'Project features',
  choices: allChoices.filter(({ value }) => !stylingChoices.some((choice) => choice.value === value)),
  bypass: bypassFeaturePrompt,
}

export function projectPrompts(base: string): PlopGeneratorConfig['prompts'] {
  return [
    {
      type: 'input',
      name: 'projectDirectory',
      message: 'Project directory',
      default: 'my-app',
      validate: (input: string) => validateProjectDirectory(input, base),
    },
    {
      type: 'confirm',
      name: 'monorepo',
      message: 'Use a monorepo structure?',
      default: false,
    },
    {
      type: 'input',
      name: 'scope',
      message: 'Workspace package scope',
      default: defaultScope,
      when: (answers: Partial<ProjectAnswers>) => Boolean(answers.monorepo),
      filter: normalizeScope,
      validate: validateScope,
    },
    {
      type: 'list',
      name: 'styling',
      message: 'Styling',
      choices: stylingChoices,
      default: defaultStyling,
    },
    featuresPrompt,
    { type: 'confirm', name: 'git', message: 'Initialize Git and create the initial commit?', default: true },
    { type: 'confirm', name: 'install', message: 'Install dependencies with pnpm?', default: true },
  ]
}
