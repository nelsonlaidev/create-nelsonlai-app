import type { PlopGeneratorConfig } from 'plop'
import type { Framework } from '@/core/feature-resolver'

import { features } from '@/core/feature-resolver'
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
  framework: Framework
  monorepo: boolean
  scope?: string
  features: string[]
  git: boolean
  install: boolean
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
      type: 'list',
      name: 'framework',
      message: 'Framework',
      choices: [
        { name: 'Next.js', value: 'nextjs' },
        { name: 'TanStack Start', value: 'tanstack-start' },
      ],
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
      type: 'checkbox',
      name: 'features',
      message: 'Project features',
      choices: features.map(({ name, description, checked }) => ({
        name: `${name} — ${description}`,
        value: name,
        checked,
      })),
    },
    { type: 'confirm', name: 'git', message: 'Initialize Git and create the initial commit?', default: true },
    { type: 'confirm', name: 'install', message: 'Install dependencies with pnpm?', default: true },
  ]
}
