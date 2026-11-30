import type { Feature } from '@/core/feature-resolver'

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { parseDocument } from 'yaml'

export const lefthook: Feature = {
  name: 'lefthook',
  description: 'Run selected checks on staged files',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  devDependencies: { lefthook: '2.2.4' },
  scripts: { 'hooks:install': 'lefthook install' },
}

export async function configureLefthook(directory: string) {
  const file = path.join(directory, 'pnpm-workspace.yaml')
  const contents = await readFile(file, 'utf-8').catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return ''
    throw error
  })
  const workspace = parseDocument(contents)
  const [error] = workspace.errors
  if (error) throw error
  // The generator installs hooks explicitly in the new repository after Git initialization.
  workspace.setIn(['allowBuilds', 'lefthook'], false)
  await writeFile(file, workspace.toString())
}
