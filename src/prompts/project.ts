import type { PlopGeneratorConfig } from 'plop'
import type { Framework } from '@/core/feature-resolver'

import { features } from '@/core/feature-resolver'
import { validateProjectDirectory } from '@/core/project-directory'

export type ProjectAnswers = {
  projectDirectory: string
  framework: Framework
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
