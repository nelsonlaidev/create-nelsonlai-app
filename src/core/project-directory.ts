import {
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmdirSync,
  unlinkSync,
} from 'node:fs'
import path from 'node:path'

export function validateProjectDirectory(input: string, base = process.cwd()): true | string {
  if (!input.trim()) return 'Enter a project directory.'
  const destination = path.resolve(base, input)
  const name = path.basename(destination)
  if (name.length > 214 || !/^[a-z0-9][a-z0-9._-]*$/.test(name)) {
    return 'Use a lowercase project name starting with a letter or number for the final directory name.'
  }
  const entry = lstatSync(destination, { throwIfNoEntry: false })
  if (entry && !entry.isDirectory()) return `The destination "${destination}" is not a directory.`
  if (entry && readdirSync(destination).length > 0) return `The directory "${destination}" is not empty.`
  return true
}

export function writeProjectFiles(staging: string, destination: string) {
  const validation = validateProjectDirectory(destination)
  if (validation !== true) throw new Error(validation)
  if (!existsSync(destination)) {
    renameSync(staging, destination)
    return
  }

  // Keep the existing directory itself, especially when the caller's shell is inside it.
  const rollback: Array<() => void> = []
  try {
    const entries = readdirSync(staging, { recursive: true, withFileTypes: true })
    // Create parents first so rollback can remove children first.
    for (const entry of entries.toSorted((a, b) => a.parentPath.length - b.parentPath.length)) {
      const source = path.join(entry.parentPath, entry.name)
      const target = path.join(destination, path.relative(staging, source))
      if (entry.isDirectory()) {
        mkdirSync(target)
        rollback.push(() => {
          rmdirSync(target)
        })
      } else {
        copyFileSync(source, target, constants.COPYFILE_EXCL)
        rollback.push(() => {
          unlinkSync(target)
        })
      }
    }
  } catch (error) {
    for (const undo of rollback.toReversed()) undo()
    throw error
  }
}
