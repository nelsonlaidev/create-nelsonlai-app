import path from 'node:path'

import { execa } from 'execa'

export function formatSetupCommands(directory: string, commands: string[][]) {
  const steps = commands.map((args) => `  pnpm ${args.join(' ')}`)
  const relative = path.relative(process.cwd(), directory)
  if (relative) {
    if (process.platform === 'win32') {
      steps.unshift(`  Set-Location -LiteralPath '${relative.replaceAll("'", "''")}'`)
    } else {
      const target = relative.startsWith('-') ? `./${relative}` : relative
      const quoted = /^[\w./-]+$/.test(target) ? target : `'${target.replaceAll("'", "'\\''")}'`
      steps.unshift(`  cd ${quoted}`)
    }
  }
  return steps.join('\n')
}

export async function installDependencies(directory: string, commands: string[][]) {
  for (const [index, args] of commands.entries()) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- Setup commands depend on earlier commands succeeding.
      await execa('pnpm', args, { cwd: directory, stdio: 'inherit' })
    } catch (error) {
      const remaining = formatSetupCommands(directory, commands.slice(index))
      throw new Error(`${String(error)}\nTo resume setup:\n${remaining}`, {
        cause: error,
      })
    }
  }
  return 'Dependency and tool setup complete'
}
