import path from 'node:path'

import { execa } from 'execa'

export type SetupCommand = [program: 'pnpm' | 'git', ...args: string[]]

export function formatSetupCommands(directory: string, commands: SetupCommand[]) {
  const steps = commands.map((command) => {
    const args = command.map((arg) => (arg.includes(' ') ? `"${arg}"` : arg))
    return `  ${args.join(' ')}`
  })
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

export async function runSetupCommands(directory: string, commands: SetupCommand[]) {
  for (const [index, [program, ...args]] of commands.entries()) {
    try {
      // Setup commands depend on earlier commands succeeding.
      // oxlint-disable-next-line no-await-in-loop
      await execa(program, args, { cwd: directory, stdio: 'inherit' })
    } catch (error) {
      const remaining = formatSetupCommands(directory, commands.slice(index))
      throw new Error(`${String(error)}\nTo resume setup:\n${remaining}`, {
        cause: error,
      })
    }
  }
  return 'Project setup complete'
}
