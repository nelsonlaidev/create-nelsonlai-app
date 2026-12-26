import type { Document } from 'yaml'

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { isMap, isNode, parseDocument } from 'yaml'

async function readWorkspaceDocument(file: string, createIfMissing = false) {
  let contents: string
  try {
    contents = await readFile(file, 'utf-8')
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
    if (!createIfMissing) return
    contents = ''
  }

  const workspace = parseDocument(contents)
  const [error] = workspace.errors
  if (error) throw error

  return { contents, workspace }
}

function spaceWorkspaceSections(workspace: Document) {
  if (!isMap(workspace.contents)) return
  for (const [index, pair] of workspace.contents.items.entries()) {
    if (index === 0) continue
    const key = isNode(pair.key) ? pair.key : workspace.createNode(pair.key)
    key.spaceBefore = true
    pair.key = key
  }
}

export async function configureWorkspace(directory: string, catalog: Record<string, string>) {
  const catalogEntries = Object.entries(catalog).toSorted(([a], [b]) => a.localeCompare(b))
  if (catalogEntries.length === 0) return

  const file = path.join(directory, 'pnpm-workspace.yaml')
  const loaded = await readWorkspaceDocument(file, true)
  if (!loaded) return
  const { workspace } = loaded

  workspace.set('catalogMode', 'strict')
  workspace.set('catalog', { unused: 'prune', entries: Object.fromEntries(catalogEntries) })

  spaceWorkspaceSections(workspace)

  await writeFile(file, workspace.toString())
}

export async function formatWorkspaceFile(directory: string) {
  const file = path.join(directory, 'pnpm-workspace.yaml')
  const loaded = await readWorkspaceDocument(file)
  if (!loaded) return
  const { contents, workspace } = loaded

  spaceWorkspaceSections(workspace)

  const formatted = workspace.toString()
  if (formatted !== contents) {
    await writeFile(file, formatted)
  }
}
