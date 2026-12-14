import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { parseDocument } from 'yaml'

export async function configureWorkspace(directory: string, lefthook: boolean, integration?: string) {
  if (!lefthook && !integration) return

  const file = path.join(directory, 'pnpm-workspace.yaml')
  const contents = await readFile(file, 'utf-8').catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return ''
    throw error
  })

  const workspace = parseDocument(contents)
  const [error] = workspace.errors
  if (error) throw error

  if (lefthook) {
    // The generator installs hooks explicitly in the new repository after Git initialization.
    workspace.setIn(['allowBuilds', 'lefthook'], false)
  }

  if (integration) workspace.setIn(['overrides', '@next/env'], `npm:@varlock/nextjs-integration@${integration}`)

  await writeFile(file, workspace.toString())
}
