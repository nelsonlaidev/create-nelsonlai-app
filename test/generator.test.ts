import type { CompilerOptions } from 'typescript'
import type { PackageManifest } from '@/actions/merge-package-json'
import type { ProjectAnswers } from '@/prompts/project'

import { once } from 'node:events'
import { mkdir, mkdtempDisposable, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { execa } from 'execa'
import nodePlop from 'node-plop'
import { beforeAll, expect, test, vi } from 'vitest'
import { parse } from 'yaml'

import { configureWorkspace } from '@/actions/configure-workspace'
import { mergePackageJson } from '@/actions/merge-package-json'
import { features, frameworks, resolveFeatures } from '@/core/feature-resolver'
import { tailwindStylesheets } from '@/features/tailwindcss'

import generatorPackage from '../package.json' with { type: 'json' }

const bin = fileURLToPath(new URL(`../${generatorPackage.bin['create-nelsonlai-app']}`, import.meta.url))

function expectDependencyVersions(manifest: Required<PackageManifest>) {
  const { typescript, ...devDependencies } = manifest.devDependencies
  expect(typescript).toMatch(/^6\.0\.\d+$/)
  for (const [name, version] of Object.entries({ ...manifest.dependencies, ...devDependencies })) {
    expect(version).toBe(name === 'nitro' ? '3.1.0-rc.1' : '9.8.7')
  }
}

beforeAll(async () => {
  const registry = createServer((request, response) => {
    const url = request.url ?? ''
    if (!/^\/(?:@[\w-]+%2f)?[\w.-]+\/latest$/i.test(url) || url === '/missing/latest') {
      response.writeHead(404).end()
      return
    }
    let version = '9.8.7'
    if (url === '/nitro/latest') version = '3.1.0-rc.1'
    if (url === '/invalid/latest') version = 'latest'
    response.end(JSON.stringify({ version }))
  })
  registry.listen(0, '127.0.0.1')
  await once(registry, 'listening')
  const address = registry.address()
  if (!address || typeof address === 'string') throw new Error('Missing registry address.')
  vi.stubEnv('npm_config_registry', `http://127.0.0.1:${address.port}/`)
  return async () => {
    vi.unstubAllEnvs()
    await registry[Symbol.asyncDispose]()
  }
})

test.each(['missing', 'invalid'])('a %s registry version leaves the manifest intact', async (name) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-registry-'))
  const file = path.join(dir.path, 'package.json')
  const original = JSON.stringify({ dependencies: { [name]: 'latest' } })
  await writeFile(file, original)
  await expect(mergePackageJson(dir.path, [])).rejects.toThrow(`Cannot resolve ${name}@latest`)
  expect(await readFile(file, 'utf-8')).toBe(original)
})

test('the CLI handles help and argument errors before prompting or creating files', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-args-'))
  const help = await execa(process.execPath, [bin, '--help'], { cwd: dir.path })

  expect(help.stdout).toContain('[project-directory]')
  expect(help.stdout).toContain('Path to the project directory')
  for (const flag of ['--git', '--no-git', '--install', '--no-install']) {
    expect(help.stdout).toContain(flag)
  }

  await Promise.all(
    [
      { args: ['first', 'second'], message: /too many arguments/ },
      { args: ['--unknown'], message: /unknown option/ },
      { args: ['--framework'], message: /argument missing/ },
    ].map(async ({ args, message }) => {
      const result = await execa(process.execPath, [bin, ...args], { cwd: dir.path, reject: false })
      expect(result.exitCode).toBe(1)
      expect(result.stderr).toMatch(message)
    }),
  )

  expect(await readdir(dir.path)).toStrictEqual([])
})

test('the project prompt preselects all features except Dependabot and accepts an explicit subset or none', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-prompts-'))
  const plop = await nodePlop(fileURLToPath(new URL('../dist/plopfile.js', import.meta.url)), {
    destBasePath: dir.path,
    force: false,
  })
  const project = plop.getGenerator('project')
  const prompts = project.prompts as Array<{ name: string; choices?: Array<{ checked: boolean; value: string }> }>
  const choices = prompts.find(({ name }) => name === 'features')?.choices ?? []

  expect(choices.filter(({ checked }) => checked).map(({ value }) => value)).toStrictEqual(
    features.map(({ name }) => name).filter((name) => name !== 'dependabot'),
  )
  expect(choices).toContainEqual(expect.objectContaining({ value: 'dependabot', checked: false }))

  for (const selected of [['agents'], ['dependabot'], ['tailwindcss'], ['oxlint', 'oxfmt'], []]) {
    // The cases share an interactive prompt instance.
    // oxlint-disable-next-line no-await-in-loop
    const answers = (await project.runPrompts(['demo', 'nextjs', selected.join(','), 'no', 'no'])) as ProjectAnswers
    expect(answers.features).toStrictEqual(selected)
  }
})

test('selected features preserve framework scripts, packages, and metadata', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-manifest-'))
  const file = path.join(dir.path, 'package.json')
  const manifest = {
    name: 'demo',
    scripts: { dev: 'vite dev' },
    dependencies: { react: '19' },
    imports: { '#/*': './src/*' },
    engines: { node: '>=26' },
    packageManager: 'pnpm@12.23.0',
  }
  await writeFile(file, JSON.stringify(manifest))

  const selected = resolveFeatures('nextjs', ['oxlint', 'oxlint'])
  expect(selected).toHaveLength(1)
  const [oxlint] = selected

  await mergePackageJson(dir.path, selected)
  expect(JSON.parse(await readFile(file, 'utf-8'))).toStrictEqual({
    ...manifest,
    type: 'module',
    scripts: {
      ...manifest.scripts,
      typecheck: 'tsc --noEmit',
      ...oxlint?.scripts,
    },
    devDependencies: Object.fromEntries(Object.keys(oxlint?.devDependencies ?? {}).map((name) => [name, '9.8.7'])),
  })
})

const featureSelections = [
  { name: 'minimal', args: ['--features', ''], knip: false, reactCompiler: false },
  { name: 'defaults', args: [], knip: true, reactCompiler: true },
  { name: 'knip-only', args: ['--features', 'knip'], knip: true, reactCompiler: false },
  { name: 'compiler-only', args: ['--features', 'react-compiler'], knip: false, reactCompiler: true },
]

test.each(featureSelections)(
  'scaffolds a $name Next.js project with App Router and the selected features',
  async ({ name, args, knip, reactCompiler }) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-nextjs-'))
    const defaults = name === 'defaults'

    const { stdout } = await execa(
      process.execPath,
      [bin, name, '--framework', 'nextjs', '--no-git', '--no-install', ...args],
      { cwd: dir.path, env: { PATH: '' } },
    )

    const project = path.join(dir.path, name)
    const paths = await readdir(project, { recursive: true })
    const files = new Set(paths.map((file) => file.split(path.sep).join('/')))
    const manifest = JSON.parse(
      await readFile(path.join(project, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>

    expectDependencyVersions(manifest)
    expect(manifest.engines.node).toBe('>=24.15.0')
    expect(manifest.packageManager).toBe(generatorPackage.packageManager)

    expect(files.has('.github/dependabot.yml')).toBe(false)
    for (const file of ['.vscode/settings.json', '.vscode/extensions.json']) {
      expect(files.has(file)).toBe(defaults)
    }

    expect(manifest.scripts.typecheck).toBe('tsc --noEmit')
    expect(manifest.scripts.knip).toBe(knip ? 'knip' : undefined)
    expect(manifest.scripts['hooks:install']).toBe(defaults ? 'lefthook install' : undefined)
    expect(manifest.devDependencies.knip).toBe(knip ? '9.8.7' : undefined)
    expect(files.has('knip.config.ts')).toBe(knip)
    expect(files.has('.github/workflows/ci.yml')).toBe(defaults)

    expect(manifest.scripts.build).toBe('next build')
    expect(manifest.scripts.dev).toBe('next dev')
    expect(manifest.scripts.start).toBe('next start')
    expect(manifest.dependencies.next).toBeTruthy()

    const integration = manifest.dependencies['@varlock/nextjs-integration']
    expect(Boolean(integration)).toBe(defaults)
    expect('varlock' in manifest.dependencies).toBe(defaults)
    const workspace = parse(await readFile(path.join(project, 'pnpm-workspace.yaml'), 'utf-8')) as {
      overrides?: Record<string, string>
    }
    expect(workspace.overrides?.['@next/env']).toBe(
      defaults ? `npm:@varlock/nextjs-integration@${integration}` : undefined,
    )

    const config = await readFile(path.join(project, 'next.config.ts'), 'utf-8')
    expect(config.includes('withVarlock(config)')).toBe(defaults)
    expect(config.includes('reactCompiler: true')).toBe(reactCompiler)
    expect('babel-plugin-react-compiler' in manifest.devDependencies).toBe(reactCompiler)
    expect(manifest.devDependencies).not.toHaveProperty('oxc-transform-react')
    expect(manifest.devDependencies['@nelsonlaidev/typescript-config']).toBeTruthy()
    expect(manifest.devDependencies.vite).toBeUndefined()

    for (const dependency of ['tailwindcss', '@tailwindcss/postcss']) {
      expect(dependency in manifest.devDependencies).toBe(defaults)
    }

    for (const file of ['next.config.ts', 'src/app/page.tsx', 'src/app/layout.tsx']) {
      expect(files).toContain(file)
    }
    for (const file of ['vite.config.ts', 'src/router.tsx', 'src/routes']) {
      expect(files).not.toContain(file)
    }
    for (const file of ['src/app/globals.css', 'postcss.config.mjs']) {
      expect(files.has(file)).toBe(defaults)
    }

    const tsconfig = JSON.parse(await readFile(path.join(project, 'tsconfig.json'), 'utf-8')) as {
      extends: string
      compilerOptions: CompilerOptions
    }
    expect(Object.keys(tsconfig).slice(0, 3)).toStrictEqual(['compilerOptions', 'extends', 'include'])
    expect(tsconfig.extends).toBe('@nelsonlaidev/typescript-config/nextjs.json')
    expect(tsconfig.compilerOptions.paths).toStrictEqual({ '@/*': ['./src/*'] })

    expect(stdout).toContain('pnpm exec next typegen')
    expect(stdout).not.toContain('pnpm build')
  },
)

test.each(featureSelections)(
  'scaffolds a $name TanStack Start project with pinned dependencies without running external commands',
  async ({ name, args, knip, reactCompiler }) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-tanstack-'))
    const defaults = name === 'defaults'

    const { stdout } = await execa(
      process.execPath,
      [bin, name, '--framework', 'tanstack-start', '--no-git', '--no-install', ...args],
      { cwd: dir.path, env: { PATH: '' } },
    )

    const project = path.join(dir.path, name)
    const manifest = JSON.parse(
      await readFile(path.join(project, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>

    expect(manifest.name).toBe(name)
    expectDependencyVersions(manifest)
    expect(manifest.engines.node).toBe('>=24.15.0')
    expect(manifest.packageManager).toBe(generatorPackage.packageManager)

    expect(manifest.scripts['generate-routes']).toBeUndefined()
    expect(manifest.scripts.start).toBeUndefined()
    expect(manifest.scripts.typecheck).toBe('tsc --noEmit')
    expect(manifest.scripts.knip).toBe(knip ? 'knip' : undefined)
    expect(manifest.scripts['hooks:install']).toBe(defaults ? 'lefthook install' : undefined)
    expect(manifest.devDependencies.knip).toBe(knip ? '9.8.7' : undefined)

    expect(manifest).not.toHaveProperty('imports')
    expect(manifest).not.toHaveProperty('pnpm')

    expect(manifest.devDependencies['@nelsonlaidev/typescript-config']).toBeTruthy()
    for (const dependency of [
      '@tanstack/devtools-vite',
      '@tanstack/react-devtools',
      '@tanstack/react-router-devtools',
    ]) {
      expect(manifest.devDependencies[dependency]).toBeTruthy()
      expect(manifest.dependencies).not.toHaveProperty(dependency)
    }
    expect(manifest.dependencies.nitro).toBeTruthy()
    expect(manifest.devDependencies).not.toHaveProperty('nitro')
    expect(manifest.devDependencies).not.toHaveProperty('@tanstack/router-cli')

    expect('varlock' in manifest.dependencies).toBe(defaults)
    expect('@varlock/vite-integration' in manifest.devDependencies).toBe(defaults)
    const config = await readFile(path.join(project, 'vite.config.ts'), 'utf-8')
    expect(config).toContain("import { devtools } from '@tanstack/devtools-vite'")
    expect(config).toContain('devtools()')
    expect(config.indexOf('devtools()')).toBeLessThan(config.indexOf('tanstackStart()'))
    expect(config).toContain("import { nitro } from 'nitro/vite'")
    expect(config).toContain('nitro()')
    expect(config.includes('varlockVitePlugin()')).toBe(defaults)

    const rootRoute = await readFile(path.join(project, 'src/routes/__root.tsx'), 'utf-8')
    expect(rootRoute).toContain("import { TanStackDevtools } from '@tanstack/react-devtools'")
    expect(rootRoute).toContain("import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'")
    expect(rootRoute).toContain('<TanStackDevtools')
    expect(rootRoute).toContain('<TanStackRouterDevtoolsPanel />')

    expect(config).toContain(reactCompiler ? 'viteReact({ compiler: true })' : 'viteReact()')
    expect(manifest.devDependencies['oxc-transform-react']).toBe(reactCompiler ? '9.8.7' : undefined)
    for (const dependency of [
      'babel-plugin-react-compiler',
      '@babel/core',
      '@rolldown/plugin-babel',
      '@types/babel__core',
    ]) {
      expect(manifest.devDependencies).not.toHaveProperty(dependency)
    }

    for (const dependency of ['tailwindcss', '@tailwindcss/vite']) {
      expect(dependency in manifest.devDependencies).toBe(defaults)
    }

    expect(stdout).not.toContain('tsr generate')
    expect(stdout).toContain('pnpm build')
    expect(stdout.includes('pnpm run env:generate')).toBe(defaults)
    expect(manifest.scripts['env:generate']).toBe(defaults ? 'varlock codegen' : undefined)

    const ignores = await readFile(path.join(project, '.gitignore'), 'utf-8')
    expect(ignores).toMatch(/^# Environment Variables\n\.env\*$/m)
    expect(ignores.includes('!.env.schema')).toBe(defaults)
    expect(ignores.includes('# Varlock\nsrc/env.ts')).toBe(defaults)

    const workspace = parse(await readFile(path.join(project, 'pnpm-workspace.yaml'), 'utf-8')) as {
      saveExact: boolean
      allowBuilds: Record<string, boolean>
    }
    expect(workspace.saveExact).toBe(true)
    expect(workspace.allowBuilds.esbuild).toBe(true)
    expect(workspace.allowBuilds.lefthook).toBe(defaults ? false : undefined)

    const files = await readdir(project, { recursive: true })
    expect(files).not.toContain(path.normalize('.github/dependabot.yml'))
    for (const file of ['.vscode/settings.json', '.vscode/extensions.json']) {
      expect(files.includes(path.normalize(file))).toBe(defaults)
    }
    expect(files.includes(path.join('.github', 'workflows', 'ci.yml'))).toBe(defaults)
    expect(files.includes('knip.config.ts')).toBe(knip)
    expect(files.includes('.env.schema')).toBe(defaults)
    for (const file of ['.cta.json', '.npmrc', 'tsr.config.json']) expect(files).not.toContain(file)
  },
)

test.each([
  { framework: 'nextjs', args: [] },
  { framework: 'tanstack-start', args: [] },
  { framework: 'tanstack-start', args: ['--features', 'github-actions'] },
  { framework: 'nextjs', args: ['--features', 'github-actions,oxfmt'] },
  { framework: 'tanstack-start', args: ['--features', 'github-actions,oxlint,cspell'] },
])('GitHub Actions runs the selected scripts in build order for $framework with $args', async ({ framework, args }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-ci-'))

  await execa(process.execPath, [bin, 'demo', '--framework', framework, '--no-git', '--no-install', ...args], {
    cwd: dir.path,
  })

  const project = path.join(dir.path, 'demo')
  const manifest = JSON.parse(await readFile(path.join(project, 'package.json'), 'utf-8')) as Required<PackageManifest>
  const workflow = parse(await readFile(path.join(project, '.github/workflows/ci.yml'), 'utf-8')) as {
    concurrency: { group: string; 'cancel-in-progress': string }
    jobs: { checks: { steps: Array<{ uses?: string; run?: string; parallel?: Array<{ run: string }> }> } }
  }

  expect(workflow.concurrency).toStrictEqual({
    group: `\${{ github.workflow }}-\${{ github.event.pull_request.number || github.ref }}`,
    'cancel-in-progress': `\${{ github.event_name == 'pull_request' }}`,
  })

  const { steps } = workflow.jobs.checks
  const pnpmSetup = steps.find((step) => step.uses?.startsWith('pnpm/action-setup@'))
  expect(pnpmSetup).toBeDefined()
  expect(pnpmSetup).not.toHaveProperty('with.version')

  const parallelGroups = steps.flatMap(({ parallel }) => (parallel ? [parallel.map((step) => step.run)] : []))
  expect(parallelGroups).toStrictEqual(
    manifest.scripts['format:check'] && manifest.scripts.spellcheck ? [['pnpm format:check', 'pnpm spellcheck']] : [],
  )

  const scripts = ['env:generate', 'build', 'format:check', 'spellcheck', 'lint', 'typecheck', 'knip']
  expect(steps.flatMap(({ run, parallel }) => parallel?.map((step) => step.run) ?? run ?? [])).toStrictEqual([
    'pnpm install --frozen-lockfile',
    ...scripts.filter((script) => script in manifest.scripts).map((script) => `pnpm ${script}`),
  ])
})

test.each([
  { framework: 'nextjs', tools: [] },
  { framework: 'nextjs', tools: ['oxlint', 'cspell', 'tailwindcss'] },
  { framework: 'tanstack-start', tools: ['oxfmt', 'varlock'] },
  { framework: 'tanstack-start', tools: ['oxfmt', 'oxlint', 'tailwindcss', 'cspell'] },
])('VS Code configures $framework for $tools', async ({ framework, tools }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-vscode-'))

  await execa(
    process.execPath,
    [bin, 'demo', '--framework', framework, '--features', ['vscode', ...tools].join(','), '--no-git', '--no-install'],
    { cwd: dir.path },
  )

  const project = path.join(dir.path, 'demo')
  const settings = JSON.parse(await readFile(path.join(project, '.vscode/settings.json'), 'utf-8')) as Record<
    string,
    unknown
  >
  const { recommendations } = JSON.parse(await readFile(path.join(project, '.vscode/extensions.json'), 'utf-8')) as {
    recommendations: string[]
  }

  expect(settings['js/ts.tsdk.path']).toBe('node_modules/typescript/lib')
  expect(settings['js/ts.tsdk.promptToUseWorkspaceVersion']).toBe(true)
  expect(settings['js/ts.preferences.preferTypeOnlyAutoImports']).toBe(true)

  for (const key of ['files.watcherExclude', 'search.exclude', 'files.readonlyInclude']) {
    expect(settings[key]).toStrictEqual(framework === 'tanstack-start' ? { '**/routeTree.gen.ts': true } : undefined)
  }

  expect(settings['editor.codeActionsOnSave']).toStrictEqual(
    tools.includes('oxlint') ? { 'source.fixAll.oxc': 'explicit' } : undefined,
  )
  expect(settings['editor.defaultFormatter']).toBe(tools.includes('oxfmt') ? 'oxc.oxc-vscode' : undefined)
  expect(settings['editor.formatOnSave']).toBe(tools.includes('oxfmt') ? true : undefined)
  expect(settings['tailwindCSS.experimental.configFile']).toBeUndefined()

  expect(recommendations).toStrictEqual([
    ...(tools.includes('tailwindcss') ? ['bradlc.vscode-tailwindcss'] : []),
    ...(tools.includes('oxlint') || tools.includes('oxfmt') ? ['oxc.oxc-vscode'] : []),
    ...(tools.includes('cspell') ? ['streetsidesoftware.code-spell-checker'] : []),
    ...(tools.includes('varlock') ? ['varlock.env-spec-language'] : []),
  ])
})

test.each([false, true])('Dependabot groups weekly updates with GitHub Actions enabled: %s', async (ci) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-dependabot-'))
  const selected = ci ? 'dependabot,github-actions' : 'dependabot'

  await execa(
    process.execPath,
    [bin, 'demo', '--framework', 'nextjs', '--features', selected, '--no-git', '--no-install'],
    { cwd: dir.path },
  )

  const config = parse(await readFile(path.join(dir.path, 'demo/.github/dependabot.yml'), 'utf-8')) as {
    version: number
    updates: Array<{ 'package-ecosystem': string; ignore?: unknown }>
  }

  expect(config.version).toBe(2)
  expect(config.updates.map((entry) => entry['package-ecosystem'])).toStrictEqual(
    ci ? ['npm', 'github-actions'] : ['npm'],
  )

  for (const entry of config.updates) {
    expect(entry).toMatchObject({
      directory: '/',
      schedule: { interval: 'weekly', day: 'monday', time: '09:00', timezone: 'Asia/Hong_Kong' },
      groups: { 'minor-and-patch': { patterns: ['*'], 'update-types': ['minor', 'patch'] } },
    })
    expect(entry.ignore).toStrictEqual(
      entry['package-ecosystem'] === 'npm' ? [{ 'dependency-name': 'typescript', versions: ['>=6.1.0'] }] : undefined,
    )
  }
})

test('Oxlint loads only the presets and peers for the selected stack', async () => {
  const plop = await nodePlop()
  const template = await readFile(
    new URL('../src/features/oxlint/templates/oxlint.config.ts.hbs', import.meta.url),
    'utf-8',
  )

  for (const framework of frameworks) {
    for (const tailwindcss of [false, true]) {
      const selected = tailwindcss ? ['oxlint', 'tailwindcss'] : ['oxlint']
      const [oxlint] = resolveFeatures(framework, selected)
      const devDependencies = oxlint?.devDependencies ?? {}
      const config = plop.renderString(template, {
        nextjs: framework === 'nextjs',
        tanstackStart: framework === 'tanstack-start',
        tailwindcss,
        tailwindStylesheet: tailwindStylesheets[framework],
      })

      expect(devDependencies['@nelsonlaidev/oxlint-config']).toBeTruthy()
      expect('eslint-plugin-better-tailwindcss' in devDependencies).toBe(tailwindcss)

      expect(config).toMatch(/from '@nelsonlaidev\/oxlint-config'/)
      expect(config).toMatch(/react\(\)/)
      expect(config.includes('nextjs()')).toBe(framework === 'nextjs')
      expect(config).not.toContain('next-env.d.ts')
      expect(config.includes('tailwindcss()')).toBe(tailwindcss)
      const entryPoint = framework === 'nextjs' ? './src/app/globals.css' : './src/styles/index.css'
      expect(config.includes(entryPoint)).toBe(tailwindcss)
    }
  }
})

test('a conflicting script leaves the manifest intact', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-conflict-'))
  const file = path.join(dir.path, 'package.json')
  const original = '{"scripts":{"lint":"custom-lint"}}'
  await writeFile(file, original)

  await expect(mergePackageJson(dir.path, resolveFeatures('nextjs', ['varlock', 'oxlint']))).rejects.toThrow(
    /scripts\.lint/,
  )
  expect(await readFile(file, 'utf-8')).toBe(original)
})

test('Lefthook keeps existing pnpm build settings', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-lefthook-'))
  const file = path.join(dir.path, 'pnpm-workspace.yaml')
  await writeFile(file, 'packages: [.]\nallowBuilds:\n  esbuild: true\n')

  await configureWorkspace(dir.path, true)
  expect(parse(await readFile(file, 'utf-8'))).toStrictEqual({
    packages: ['.'],
    allowBuilds: { esbuild: true, lefthook: false },
  })
})

test('the Lefthook template renders YAML for selected checks and for an empty selection', async () => {
  const plop = await nodePlop()
  const template = await readFile(
    new URL('../src/features/lefthook/templates/lefthook.yml.hbs', import.meta.url),
    'utf-8',
  )

  for (const names of [[], ['oxlint', 'cspell']]) {
    const checks = resolveFeatures('tanstack-start', names)
    const rendered = plop.renderString(template, { checks })

    expect(rendered).toMatch(/^glob_matcher: doublestar\n\npre-commit:/)
    expect(/\n\n {4}- name: cspell/.test(rendered)).toBe(names.includes('cspell'))

    const config = parse(rendered) as { 'pre-commit': { jobs: unknown[] } }
    expect(config['pre-commit'].jobs).toStrictEqual(checks.map(({ name, preCommit }) => ({ name, ...preCommit })))
  }
})

test.each([
  { input: "Work's {{Templates}}/apps/web", existing: false },
  { input: '../sibling/web', existing: false },
  { input: 'absolute', existing: false },
  { input: './empty/', existing: true },
  { input: '.', existing: true },
])('scaffolds $input using the final directory name', async ({ input, existing }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-target-'))
  const root = await realpath(dir.path)
  const cwd = path.join(root, 'workspace')
  await mkdir(cwd)

  const argument = input === 'absolute' ? path.join(root, 'Other Apps', 'web') : input
  const destination = path.resolve(cwd, argument)
  if (existing) await mkdir(destination, { recursive: true })
  const before = existing ? await stat(destination) : undefined

  const { stdout } = await execa(
    process.execPath,
    [bin, argument, '--framework', 'tanstack-start', '--features', 'cspell,varlock', '--no-git', '--no-install'],
    { cwd },
  )

  const name = path.basename(destination)
  const manifest = JSON.parse(await readFile(path.join(destination, 'package.json'), 'utf-8')) as PackageManifest
  expect(manifest.name).toBe(name)
  expect(await readFile(path.join(destination, '.cspell/names.txt'), 'utf-8')).toContain(`${name}\n`)
  const envSchema = await readFile(path.join(destination, '.env.schema'), 'utf-8')
  expect(envSchema).toContain('# @defaultRequired=true')
  expect(envSchema).toContain('# @defaultSensitive=true')
  expect(envSchema).toContain(`APP_NAME=${name}`)
  expect(stdout).toContain(`Created ${name} in ${destination}.`)

  const cd = stdout.split('\n').find((line) => line.startsWith('  cd ') || line.startsWith('  Set-Location '))
  expect(Boolean(cd)).toBe(input !== '.')
  const shell =
    process.platform === 'win32'
      ? await execa('powershell.exe', ['-NoProfile', '-Command', `${cd ?? ''}\n(Get-Location).Path`], { cwd })
      : await execa('sh', ['-ec', `${cd ?? ''}\npwd -P`], { cwd })
  expect(shell.stdout).toBe(destination)

  const after = await stat(destination)
  expect(after).toMatchObject(before ? { ino: before.ino } : {})
})

test('rejects invalid names, files, and nonempty directories before scaffolding', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-target-'))
  const cwd = path.join(dir.path, 'workspace')
  await mkdir(path.join(cwd, 'existing', '.git'), { recursive: true })
  await writeFile(path.join(cwd, 'file'), 'original')

  await Promise.all(
    [
      { name: 'existing', message: /not empty/ },
      { name: '.', message: /not empty/ },
      { name: 'file', message: /not a directory/ },
      { name: 'new/Bad Name', message: /lowercase project name/ },
    ].map(async ({ name, message }) => {
      const result = await execa(
        process.execPath,
        [bin, name, '--framework', 'nextjs', '--features', '', '--no-git', '--no-install'],
        { cwd, reject: false },
      )
      expect(result.exitCode).toBe(1)
      expect(result.stderr).toMatch(message)
    }),
  )

  expect(await readdir(cwd)).toStrictEqual(['existing', 'file'])
  expect(await readdir(path.join(cwd, 'existing'))).toStrictEqual(['.git'])
  expect(await readFile(path.join(cwd, 'file'), 'utf-8')).toBe('original')
})

test.each([false, true])(
  'concurrent generators leave one complete app when the target already exists: %s',
  async (existing) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-concurrent-'))
    const destination = path.join(dir.path, 'apps', 'web')
    if (existing) await mkdir(destination, { recursive: true })

    const results = await Promise.all(
      frameworks.map(async (framework) =>
        execa(
          process.execPath,
          [bin, destination, '--framework', framework, '--features', '', '--no-git', '--no-install'],
          { cwd: dir.path, reject: false },
        ),
      ),
    )

    expect(results.filter((result) => result.exitCode === 0)).toHaveLength(1)

    const nextjs = results[frameworks.indexOf('nextjs')]?.exitCode === 0
    const manifest = JSON.parse(
      await readFile(path.join(destination, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>
    expect(manifest.scripts.build).toBe(nextjs ? 'next build' : 'vite build')

    const files = await readdir(destination)
    expect(files.includes('next.config.ts')).toBe(nextjs)
    expect(files.includes('vite.config.ts')).toBe(!nextjs)
    expect(await readdir(path.dirname(destination))).toStrictEqual(['web'])
  },
)

test('Git initialization commits the scaffold even when installation is skipped', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-git-'))
  const gitConfig = path.join(dir.path, 'gitconfig')
  await writeFile(gitConfig, '[user]\n  name = Generator Test\n  email = test@example.com\n')
  const env = { GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' }
  const cwd = path.join(dir.path, 'demo')

  await execa(process.execPath, [bin, 'demo', '--framework', 'nextjs', '--git', '--no-install'], { cwd: dir.path, env })

  const log = await execa('git', ['log', '--format=%s'], { cwd, env })
  expect(log.stdout).toBe('chore: initial commit')
  const files = await execa('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd, env })
  expect(files.stdout.split('\n')).toEqual(expect.arrayContaining(['.gitignore', 'package.json', 'src/app/page.tsx']))
  const status = await execa('git', ['status', '--porcelain'], { cwd, env })
  expect(status.stdout).toBe('')
})

test('an installation failure prints the path to the generated project', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-retry-'))

  const result = await execa(
    process.execPath,
    [bin, 'Apps Folder/web', '--framework', 'nextjs', '--features', '', '--no-git', '--install'],
    {
      cwd: dir.path,
      env: { PATH: '' },
      reject: false,
    },
  )

  expect(result.exitCode).toBe(1)
  const cd = process.platform === 'win32' ? "Set-Location -LiteralPath 'Apps Folder\\web'" : "cd 'Apps Folder/web'"
  expect(result.stderr).toContain(`To resume setup:\n  ${cd}\n  pnpm install`)
  expect(await readFile(path.join(dir.path, 'Apps Folder/web/package.json'), 'utf-8')).toContain('"name": "web"')
})
