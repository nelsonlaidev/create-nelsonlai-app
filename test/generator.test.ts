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

import { configureWorkspace, formatWorkspaceFile } from '@/actions/configure-workspace'
import { mergePackageJson } from '@/actions/merge-package-json'
import { features, resolveFeatures, tanstackStartRuntimes } from '@/core/feature-resolver'
import { normalizeScope, validateScope } from '@/prompts/project'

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
    if (!/^\/(?:@[\w-]+%2f)?[\w.-]+$/i.test(url) || url === '/missing') {
      response.writeHead(404).end()
      return
    }
    const old = '2020-01-01T00:00:00Z'
    const recent = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString()
    let latest = '9.8.7'
    if (url === '/nitro') latest = '3.1.0-rc.1'
    if (url === '/invalid') latest = 'latest'
    const time: Record<string, string> = {}
    if (url !== '/undated') time[latest] = url === '/recent' ? recent : old
    if (url === '/react') {
      latest = '9.10.0'
      time[latest] = recent
      time['9.9.0'] = recent
      time['9.9.0-beta.1'] = old
      time['9.8.6'] = old
    }
    const versions = Object.fromEntries(Object.keys(time).map((version) => [version, { version }]))
    versions[latest] = { version: latest }
    response.end(JSON.stringify({ 'dist-tags': { latest }, time, versions }))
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

test.each(['missing', 'invalid', 'recent', 'undated'])(
  'a %s registry version leaves the manifest intact',
  async (name) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-registry-'))
    const file = path.join(dir.path, 'package.json')
    const original = JSON.stringify({ dependencies: { [name]: 'latest' } })
    await writeFile(file, original)
    await expect(mergePackageJson(dir.path, [])).rejects.toThrow(`Cannot resolve ${name}@latest`)
    expect(await readFile(file, 'utf-8')).toBe(original)
  },
)

test('the CLI handles help and argument errors before prompting or creating files', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-args-'))
  const help = await execa(process.execPath, [bin, '--help'], { cwd: dir.path })

  expect(help.stdout).toContain('TanStack Start')
  expect(help.stdout).not.toContain('--framework')
  expect(help.stdout).toContain('[project-directory]')
  expect(help.stdout).toContain('Path to the project directory')
  for (const flag of [
    '--runtime',
    '--styling',
    '--monorepo',
    '--no-monorepo',
    '--scope',
    '--git',
    '--no-git',
    '--install',
    '--no-install',
  ]) {
    expect(help.stdout).toContain(flag)
  }

  await Promise.all(
    [
      { args: ['first', 'second'], message: /too many arguments/ },
      { args: ['--styling', 'invalid'], message: /Unknown styling/ },
      { args: ['--unknown'], message: /unknown option/ },
      { args: ['demo', '--framework', 'tanstack-start'], message: /unknown option/ },
      { args: ['--runtime'], message: /argument missing/ },
      { args: ['demo', '--runtime', 'invalid'], message: /Unknown runtime/ },
      {
        args: ['demo', '--runtime', 'cloudflare', '--features', 'varlock', '--no-git', '--no-install'],
        message: /varlock/,
      },
      { args: ['demo', '--no-monorepo', '--scope', '@acme'], message: /--scope cannot be used with --no-monorepo/ },
      { args: ['demo', '--monorepo', '--scope', 'Bad Scope'], message: /lowercase npm scope/ },
      { args: ['demo', '--scope', ''], message: /lowercase npm scope/ },
    ].map(async ({ args, message }) => {
      const result = await execa(process.execPath, [bin, ...args], { cwd: dir.path, reject: false })
      expect(result.exitCode).toBe(1)
      expect(result.stderr).toMatch(message)
    }),
  )

  expect(await readdir(dir.path)).toStrictEqual([])
})

test('the project prompt defaults to Panda CSS and accepts an explicit subset or none', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-prompts-'))
  const plop = await nodePlop(fileURLToPath(new URL('../dist/plopfile.js', import.meta.url)), {
    destBasePath: dir.path,
    force: false,
  })
  const project = plop.getGenerator('project')
  const prompts = project.prompts as Array<{
    name: string
    default?: unknown
    when?: (answers: Partial<ProjectAnswers>) => boolean
    choices?:
      | Array<{ checked: boolean; value: string }>
      | ((answers: Partial<ProjectAnswers>) => Array<{ checked: boolean; value: string }>)
  }>
  const runtimePrompt = prompts.find(({ name }) => name === 'runtime')
  expect(runtimePrompt?.default).toBe('nitro')
  expect(
    typeof runtimePrompt?.choices === 'function'
      ? runtimePrompt.choices({}).map(({ value }) => value)
      : runtimePrompt?.choices?.map(({ value }) => value),
  ).toStrictEqual(['nitro', 'cloudflare'])
  expect(runtimePrompt?.when).toBeUndefined()

  expect(prompts.find(({ name }) => name === 'monorepo')?.default).toBe(false)
  expect(prompts.find(({ name }) => name === 'scope')?.default).toBe('@repo')
  expect(prompts.find(({ name }) => name === 'styling')?.default).toBe('pandacss')
  const rawChoices = prompts.find(({ name }) => name === 'features')?.choices
  const nitroChoices = typeof rawChoices === 'function' ? rawChoices({ runtime: 'nitro' }) : (rawChoices ?? [])
  const cloudflareChoices = typeof rawChoices === 'function' ? rawChoices({ runtime: 'cloudflare' }) : []

  expect(nitroChoices.map(({ value }) => value)).not.toContain('pandacss')
  expect(nitroChoices.map(({ value }) => value)).not.toContain('tailwindcss')
  expect(nitroChoices.filter(({ checked }) => checked).map(({ value }) => value)).toStrictEqual(
    features.map(({ name }) => name).filter((name) => !['dependabot', 'tailwindcss', 'pandacss'].includes(name)),
  )
  expect(nitroChoices).toContainEqual(expect.objectContaining({ value: 'dependabot', checked: false }))
  expect(cloudflareChoices.map(({ value }) => value)).not.toContain('varlock')
  expect(cloudflareChoices.filter(({ checked }) => checked).map(({ value }) => value)).toStrictEqual(
    features
      .map(({ name }) => name)
      .filter((name) => !['dependabot', 'tailwindcss', 'pandacss'].includes(name) && name !== 'varlock'),
  )

  for (const selected of [['agents'], ['dependabot'], ['oxlint', 'oxfmt'], []]) {
    // The cases share an interactive prompt instance.
    // oxlint-disable-next-line no-await-in-loop
    const answers = (await project.runPrompts([
      'demo',
      'nitro',
      'no',
      '_',
      'pandacss',
      selected.join(','),
      'no',
      'no',
    ])) as ProjectAnswers
    expect(answers.monorepo).toBe(false)
    expect(answers.features).toStrictEqual(selected)
  }

  await expect(project.runPrompts(['demo', 'cloudflare', 'no', '_', 'none', 'varlock', 'no', 'no'])).rejects.toThrow(
    /varlock/,
  )

  expect(normalizeScope('acme')).toBe('@acme')
  expect(normalizeScope(' @acme/ ')).toBe('@acme')
  expect(validateScope('@repo')).toBe(true)
  expect(validateScope('repo/')).toBe(true)
  expect(validateScope('@@repo')).not.toBe(true)
  expect(validateScope('repo//')).not.toBe(true)
})

test('selected features preserve existing scripts, packages, and metadata', async () => {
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

  const selected = resolveFeatures(['oxlint', 'oxlint'])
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
  'scaffolds a $name TanStack Start project with pinned dependencies without running external commands',
  async ({ name, args, knip, reactCompiler }) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-tanstack-'))
    const defaults = name === 'defaults'

    const { stdout } = await execa(process.execPath, [bin, name, '--no-git', '--no-install', ...args], {
      cwd: dir.path,
      env: { PATH: '' },
    })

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
    expect(rootRoute).not.toContain('publicEnv')
    expect(rootRoute).toContain(`title: '${name}'`)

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

    for (const dependency of ['@pandacss/dev', '@pandacss/vite']) {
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
    expect(workspace.allowBuilds.workerd).toBeUndefined()
    expect(workspace.allowBuilds.lefthook).toBe(defaults ? true : undefined)

    const files = await readdir(project, { recursive: true })
    expect(files).not.toContain(path.normalize('.github/dependabot.yml'))
    for (const file of ['.vscode/settings.json', '.vscode/extensions.json']) {
      expect(files.includes(path.normalize(file))).toBe(defaults)
    }
    expect(files.includes(path.join('.github', 'workflows', 'ci.yml'))).toBe(defaults)
    expect(files.includes('knip.config.ts')).toBe(knip)
    expect(files.includes('.env.schema')).toBe(defaults)
    for (const file of ['.cta.json', '.npmrc', 'tsr.config.json', 'cloudflare.config.ts']) {
      expect(files).not.toContain(file)
    }
  },
)

test.each(featureSelections)(
  'scaffolds a $name TanStack Start project with Cloudflare Workers runtime',
  async ({ name, args, knip, reactCompiler }) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-tanstack-cf-'))
    const defaults = name === 'defaults'

    const { stdout } = await execa(
      process.execPath,
      [bin, name, '--runtime', 'cloudflare', '--no-git', '--no-install', ...args],
      { cwd: dir.path, env: { PATH: '' } },
    )

    const project = path.join(dir.path, name)
    const manifest = JSON.parse(
      await readFile(path.join(project, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>

    expect(manifest.name).toBe(name)
    expectDependencyVersions(manifest)
    expect(manifest.engines.node).toBe('>=24.22.0')
    expect(manifest.packageManager).toBe(generatorPackage.packageManager)

    expect(manifest.scripts).toStrictEqual({
      build: 'vite build',
      dev: 'vite dev --port 3000',
      ...(defaults ? { format: 'oxfmt', 'format:check': 'oxfmt --check', 'hooks:install': 'lefthook install' } : {}),
      ...(knip ? { knip: 'knip' } : {}),
      ...(defaults ? { lint: 'oxlint', 'lint:fix': 'oxlint --fix' } : {}),
      ...(defaults ? { prepare: 'panda codegen' } : {}),
      preview: 'vite preview',
      ...(defaults ? { spellcheck: 'cspell lint --no-progress' } : {}),
      typecheck: 'tsc --noEmit',
    })
    expect(manifest.scripts.deploy).toBeUndefined()

    expect(manifest.dependencies.nitro).toBeUndefined()
    expect(manifest.dependencies.varlock).toBeUndefined()
    expect(manifest.dependencies['@t3-oss/env-core']).toBeUndefined()
    expect(manifest.dependencies.zod).toBe('9.8.7')
    expect(manifest.devDependencies['@cloudflare/vite-plugin']).toBe('9.8.7')
    expect(manifest.devDependencies.cf).toBe('9.8.7')
    expect(manifest.devDependencies['@varlock/vite-integration']).toBeUndefined()
    expect(manifest.devDependencies['oxc-transform-react']).toBe(reactCompiler ? '9.8.7' : undefined)

    const viteConfig = await readFile(path.join(project, 'vite.config.ts'), 'utf-8')
    expect(viteConfig).toContain("import { cloudflare } from '@cloudflare/vite-plugin'")
    expect(viteConfig).toContain('cloudflare()')
    expect(viteConfig).not.toContain('viteEnvironment')
    expect(viteConfig.indexOf('cloudflare()')).toBeLessThan(viteConfig.indexOf('tanstackStart()'))
    expect(viteConfig).not.toContain('nitro')
    expect(viteConfig).not.toContain('varlockVitePlugin')
    expect(viteConfig).toContain(reactCompiler ? 'viteReact({ compiler: true })' : 'viteReact()')

    const cfConfig = await readFile(path.join(project, 'cloudflare.config.ts'), 'utf-8')
    expect(cfConfig).toContain("import { defineConfig } from 'cf/config'")
    expect(cfConfig).toContain(`name: '${name}'`)
    expect(cfConfig).toMatch(/compatibilityDate: '\d{4}-\d{2}-\d{2}'/)
    expect(cfConfig).toContain("entrypoint: '@tanstack/react-start/server-entry'")
    expect(cfConfig).toContain('observability: {\n      enabled: true,\n    }')

    const tsconfig = JSON.parse(await readFile(path.join(project, 'tsconfig.json'), 'utf-8')) as {
      include: string[]
    }
    expect(tsconfig.include).toStrictEqual(['**/*.ts', '**/*.tsx', '.cloudflare/types'])

    const ignores = await readFile(path.join(project, '.gitignore'), 'utf-8')
    expect(ignores).toContain('# Cloudflare\n.cloudflare/')
    expect(ignores).not.toContain('.output/')
    expect(ignores).not.toContain('!.env.schema')
    expect(ignores).toContain('!.env.example')
    expect(ignores).not.toContain('src/env.ts')

    const workspace = parse(await readFile(path.join(project, 'pnpm-workspace.yaml'), 'utf-8')) as {
      allowBuilds: Record<string, boolean>
    }
    expect(workspace.allowBuilds.esbuild).toBe(true)
    expect(workspace.allowBuilds.workerd).toBe(true)

    const knipConfig = knip ? await readFile(path.join(project, 'knip.config.ts'), 'utf-8') : ''
    expect(knipConfig.includes("entry: ['cloudflare.config.ts']")).toBe(knip)

    const rootRoute = await readFile(path.join(project, 'src/routes/__root.tsx'), 'utf-8')
    expect(rootRoute).toContain("import { publicEnv } from '@/env.public'")
    expect(rootRoute).toContain('title: publicEnv.VITE_APP_NAME')

    const publicEnvFile = await readFile(path.join(project, 'src/env.public.ts'), 'utf-8')
    expect(publicEnvFile).toContain("import * as z from 'zod'")
    expect(publicEnvFile).toContain('export const publicEnv = z')
    expect(publicEnvFile).toContain(`VITE_APP_NAME: z.string().min(1).default('${name}')`)
    expect(publicEnvFile).toContain('.parse(import.meta.env)')

    const envExample = await readFile(path.join(project, '.env.example'), 'utf-8')
    expect(envExample).toBe(`VITE_APP_NAME=${name}\n`)

    const ci = defaults ? await readFile(path.join(project, '.github/workflows/ci.yml'), 'utf-8') : ''
    expect(ci.includes('env:generate')).toBe(false)

    const techTerms = defaults ? await readFile(path.join(project, '.cspell/tech-terms.txt'), 'utf-8') : ''
    expect(techTerms.includes('workerd')).toBe(defaults)

    const files = await readdir(project, { recursive: true })
    expect(files).toContain('cloudflare.config.ts')
    expect(files).toContain(path.normalize('src/env.public.ts'))
    expect(files).toContain('.env.example')
    expect(files).not.toContain('.env.schema')
    expect(stdout).toContain('pnpm build')
    expect(stdout).not.toContain('pnpm run env:generate')
  },
)

test('sanitizes Cloudflare worker names', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-cf-implied-'))
  const name = 'my_app.web'

  await execa(process.execPath, [bin, name, '--runtime', 'cloudflare', '--features', '', '--no-git', '--no-install'], {
    cwd: dir.path,
    env: { PATH: '' },
  })

  const cfConfig = await readFile(path.join(dir.path, name, 'cloudflare.config.ts'), 'utf-8')
  expect(cfConfig).toContain("name: 'my-app-web'")
})

test.each([
  { args: [] },
  { args: ['--features', 'github-actions'] },
  { args: ['--features', 'github-actions,oxfmt'] },
  { args: ['--features', 'github-actions,oxlint,cspell'] },
])('GitHub Actions runs the selected scripts in build order with $args', async ({ args }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-ci-'))

  await execa(process.execPath, [bin, 'demo', '--no-git', '--no-install', ...args], {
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
  { tools: [] },
  { tools: ['oxlint', 'cspell', 'tailwindcss'] },
  { tools: ['oxfmt', 'varlock'] },
  { tools: ['oxfmt', 'oxlint', 'tailwindcss', 'cspell'] },
])('VS Code configures the selected tools $tools', async ({ tools }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-vscode-'))

  await execa(
    process.execPath,
    [bin, 'demo', '--features', ['vscode', ...tools].join(','), '--no-git', '--no-install'],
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
    expect(settings[key]).toStrictEqual({ '**/routeTree.gen.ts': true })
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

  await execa(process.execPath, [bin, 'demo', '--features', selected, '--no-git', '--no-install'], { cwd: dir.path })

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

  for (const monorepo of [false, true]) {
    for (const tailwindcss of [false, true]) {
      const selected = tailwindcss ? ['oxlint', 'tailwindcss'] : ['oxlint']
      const [oxlint] = resolveFeatures(selected, monorepo)
      const devDependencies = oxlint?.devDependencies ?? {}
      const config = plop.renderString(template, { monorepo, tailwindcss })

      expect(devDependencies['@nelsonlaidev/oxlint-config']).toBeTruthy()
      expect('eslint-plugin-better-tailwindcss' in devDependencies).toBe(tailwindcss)

      expect(config).toMatch(/from '@nelsonlaidev\/oxlint-config'/)
      expect(config).toMatch(/react\(\)/)
      expect(config.includes('tailwindcss()')).toBe(tailwindcss)
      const entryPoint = monorepo ? './src/styles/globals.css' : './src/styles/index.css'
      expect(config.includes(entryPoint)).toBe(tailwindcss)
      expect(config.includes("cwd: './packages/ui'")).toBe(monorepo && tailwindcss)
    }
  }
})

test('a conflicting script leaves the manifest intact', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-conflict-'))
  const file = path.join(dir.path, 'package.json')
  const original = '{"scripts":{"lint":"custom-lint"}}'
  await writeFile(file, original)

  await expect(mergePackageJson(dir.path, resolveFeatures(['varlock', 'oxlint']))).rejects.toThrow(/scripts\.lint/)
  expect(await readFile(file, 'utf-8')).toBe(original)
})

test('configureWorkspace keeps existing pnpm build settings', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-workspace-'))
  const file = path.join(dir.path, 'pnpm-workspace.yaml')
  await writeFile(file, 'packages: [.]\nallowBuilds:\n  esbuild: true\n  lefthook: true\n')

  await configureWorkspace(dir.path, { vite: '1.2.3' })
  expect(parse(await readFile(file, 'utf-8'))).toStrictEqual({
    packages: ['.'],
    allowBuilds: { esbuild: true, lefthook: true },
    catalog: { vite: '1.2.3' },
  })
})

test('formatWorkspaceFile inserts blank lines between top-level pnpm-workspace sections', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-workspace-format-'))
  await formatWorkspaceFile(dir.path)

  const file = path.join(dir.path, 'pnpm-workspace.yaml')
  const raw = [
    'packages:',
    '  - apps/*',
    '  - packages/*',
    'allowBuilds:',
    '  esbuild: true',
    'saveExact: true',
    'catalog:',
    '  react: 19.3.1',
    'minimumReleaseAgeExclude:',
    '  - vite@8.4.3',
    '',
  ].join('\n')
  await writeFile(file, raw)

  await formatWorkspaceFile(dir.path)

  const formatted = await readFile(file, 'utf-8')
  expect(formatted).toBe(
    [
      'packages:',
      '  - apps/*',
      '  - packages/*',
      '',
      'allowBuilds:',
      '  esbuild: true',
      '',
      'saveExact: true',
      '',
      'catalog:',
      '  react: 19.3.1',
      '',
      'minimumReleaseAgeExclude:',
      '  - vite@8.4.3',
      '',
    ].join('\n'),
  )
  expect(parse(formatted)).toStrictEqual(parse(raw))
})

test('the Lefthook template renders YAML for selected checks and for an empty selection', async () => {
  const plop = await nodePlop()
  const template = await readFile(
    new URL('../src/features/lefthook/templates/lefthook.yml.hbs', import.meta.url),
    'utf-8',
  )

  for (const names of [[], ['oxlint', 'cspell']]) {
    const checks = resolveFeatures(names)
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
    [bin, argument, '--features', 'cspell,varlock', '--no-git', '--no-install'],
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
      const result = await execa(process.execPath, [bin, name, '--features', '', '--no-git', '--no-install'], {
        cwd,
        reject: false,
      })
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
      tanstackStartRuntimes.map(async (runtime) =>
        execa(
          process.execPath,
          [bin, destination, '--runtime', runtime, '--features', '', '--no-git', '--no-install'],
          { cwd: dir.path, reject: false },
        ),
      ),
    )

    expect(results.filter((result) => result.exitCode === 0)).toHaveLength(1)

    const cloudflare = results[tanstackStartRuntimes.indexOf('cloudflare')]?.exitCode === 0
    const manifest = JSON.parse(
      await readFile(path.join(destination, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>
    expect(manifest.scripts.build).toBe('vite build')
    expect('nitro' in manifest.dependencies).toBe(!cloudflare)

    const files = await readdir(destination)
    expect(files).toContain('vite.config.ts')
    expect(files.includes('cloudflare.config.ts')).toBe(cloudflare)
    expect(await readdir(path.dirname(destination))).toStrictEqual(['web'])
  },
)

test('Git initialization commits the scaffold even when installation is skipped', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-git-'))
  const gitConfig = path.join(dir.path, 'gitconfig')
  await writeFile(gitConfig, '[user]\n  name = Generator Test\n  email = test@example.com\n')
  const env = { GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' }
  const cwd = path.join(dir.path, 'demo')

  await execa(process.execPath, [bin, 'demo', '--git', '--no-install'], { cwd: dir.path, env })

  const log = await execa('git', ['log', '--format=%s'], { cwd, env })
  expect(log.stdout).toBe('chore: initial commit')
  const files = await execa('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd, env })
  expect(files.stdout.split('\n')).toEqual(
    expect.arrayContaining(['.gitignore', 'package.json', 'src/routes/_main/index.tsx']),
  )
  const status = await execa('git', ['status', '--porcelain'], { cwd, env })
  expect(status.stdout).toBe('')
})

test('an installation failure prints the path to the generated project', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-retry-'))

  const result = await execa(process.execPath, [bin, 'Apps Folder/web', '--features', '', '--no-git', '--install'], {
    cwd: dir.path,
    env: { PATH: '' },
    reject: false,
  })

  expect(result.exitCode).toBe(1)
  const cd = process.platform === 'win32' ? "Set-Location -LiteralPath 'Apps Folder\\web'" : "cd 'Apps Folder/web'"
  expect(result.stderr).toContain(`To resume setup:\n  ${cd}\n  pnpm install`)
  expect(await readFile(path.join(dir.path, 'Apps Folder/web/package.json'), 'utf-8')).toContain('"name": "web"')
})

test.each([
  ['--styling', 'none', '--features', 'tailwindcss'],
  ['--styling', 'pandacss', '--features', 'tailwindcss'],
  ['--features', 'tailwindcss,pandacss'],
])('rejects conflicting styling options %s %s %s %s', async (...args) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-conflict-'))
  const result = await execa(process.execPath, [bin, 'demo', '--no-install', '--no-git', ...args], {
    cwd: dir.path,
    reject: false,
  })
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain('conflicts with')
  expect(await readdir(dir.path)).toStrictEqual([])
})

test('configures Panda CSS in the web workspace', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-panda-'))
  await execa(
    process.execPath,
    [bin, 'demo', '--monorepo', '--no-install', '--no-git', '--styling', 'pandacss', '--features', 'oxlint'],
    { cwd: dir.path },
  )
  const web = path.join(dir.path, 'demo/apps/web')
  const manifest = JSON.parse(await readFile(path.join(web, 'package.json'), 'utf-8')) as Required<PackageManifest>
  expect(manifest.scripts.prepare).toBe('panda codegen')
  expect(manifest.devDependencies['@pandacss/dev']).toBe('9.8.7')
  expect(manifest.devDependencies.tailwindcss).toBeUndefined()
  expect(await readFile(path.join(web, '.gitignore'), 'utf-8')).toContain('styled-system/')
  expect(await readFile(path.join(web, 'panda.config.ts'), 'utf-8')).toContain('../../packages/ui/src/**/*.{ts,tsx}')
  expect(await readFile(path.join(web, 'src/styles/index.css'), 'utf-8')).toContain(
    '@layer reset, base, tokens, recipes, utilities;',
  )
  const config = await readFile(path.join(web, 'vite.config.ts'), 'utf-8')
  expect(config).toContain('pandacss(),')
  expect(config).not.toContain('tailwindcss')
})

test.each([
  { args: ['--features', 'tailwindcss,oxlint'], tailwind: true },
  { args: ['--styling', 'none'], tailwind: false },
])('honors styling selection $args', async ({ args, tailwind }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-styling-'))
  await execa(process.execPath, [bin, 'demo', '--no-install', '--no-git', ...args], {
    cwd: dir.path,
  })
  const project = path.join(dir.path, 'demo')
  const manifest = JSON.parse(await readFile(path.join(project, 'package.json'), 'utf-8')) as Required<PackageManifest>
  expect('tailwindcss' in manifest.devDependencies).toBe(tailwind)
  expect('eslint-plugin-better-tailwindcss' in manifest.devDependencies).toBe(tailwind)
  expect(manifest.devDependencies['@pandacss/dev']).toBeUndefined()
  expect(manifest.scripts.prepare).toBeUndefined()
  expect('@tailwindcss/vite' in manifest.devDependencies).toBe(tailwind)
  const config = await readFile(path.join(project, 'vite.config.ts'), 'utf-8')
  expect(config.includes('tailwindcss()')).toBe(tailwind)
})

const monorepoVariants = [
  { label: 'tailwind', args: ['--monorepo', '--styling', 'tailwindcss'], scope: '@repo', defaults: true },
  { label: 'minimal', args: ['--monorepo', '--features', ''], scope: '@repo', defaults: false },
  { label: 'custom-scope', args: ['--scope', 'acme/', '--styling', 'tailwindcss'], scope: '@acme', defaults: true },
]

test.each(monorepoVariants)(
  'scaffolds a $label Nitro monorepo with apps/web, packages/ui, and catalog',
  async ({ label, args, scope, defaults }) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-mono-'))
    const name = `demo-${label}`

    const { stdout } = await execa(process.execPath, [bin, name, '--no-git', '--no-install', ...args], {
      cwd: dir.path,
      env: { PATH: '' },
    })

    const project = path.join(dir.path, name)
    const paths = await readdir(project, { recursive: true })
    const files = new Set(paths.map((file) => file.split(path.sep).join('/')))

    for (const file of [
      'package.json',
      'pnpm-workspace.yaml',
      'turbo.json',
      'README.md',
      '.gitignore',
      'apps/web/package.json',
      'apps/web/tsconfig.json',
      'apps/web/.gitignore',
      'packages/ui/package.json',
      'packages/ui/tsconfig.json',
      'packages/ui/src/components/button.tsx',
      'packages/ui/src/components/counter.tsx',
    ]) {
      expect(files.has(file)).toBe(true)
    }

    expect(files.has('tsconfig.json')).toBe(defaults)
    expect(files.has('.env.schema')).toBe(defaults)
    expect(files.has('apps/web/.env.schema')).toBe(defaults)
    expect(files.has('packages/ui/src/styles/globals.css')).toBe(defaults)
    expect(files.has('apps/web/vite.config.ts')).toBe(true)
    expect(files.has('vite.config.ts')).toBe(false)

    const rootManifest = JSON.parse(
      await readFile(path.join(project, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>
    expect(rootManifest.name).toBe(name)
    expect(rootManifest.engines.node).toBe('>=24.15.0')
    expect(rootManifest.packageManager).toBe(generatorPackage.packageManager)
    expect(rootManifest.scripts.build).toBe('turbo run build')
    expect(rootManifest.scripts.dev).toBe('turbo watch dev')
    expect(rootManifest.scripts.start).toBeUndefined()
    expect(rootManifest.scripts.typecheck).toBe(defaults ? 'turbo run typecheck typecheck:root' : 'turbo run typecheck')
    expect(rootManifest.scripts['typecheck:root']).toBe(defaults ? 'tsc --noEmit' : undefined)
    expect(rootManifest.scripts['env:check']).toBe(defaults ? 'turbo run env:check' : undefined)
    expect(rootManifest.scripts['env:generate']).toBe(defaults ? 'turbo run env:generate' : undefined)
    expect(rootManifest.devDependencies.turbo).toBe('9.8.7')
    expect(rootManifest.devDependencies.typescript).toBe('catalog:')
    expect(rootManifest.devDependencies['@nelsonlaidev/typescript-config']).toBe(defaults ? 'catalog:' : undefined)
    expect(rootManifest.devDependencies.varlock).toBeUndefined()

    const uiManifest = JSON.parse(
      await readFile(path.join(project, 'packages/ui/package.json'), 'utf-8'),
    ) as Required<PackageManifest> & { exports: Record<string, string> }
    expect(uiManifest.name).toBe(`${scope}/ui`)
    expect(uiManifest.exports).toStrictEqual({
      ...(defaults ? { './globals.css': './src/styles/globals.css' } : {}),
      './components/*': './src/components/*.tsx',
    })
    expect(uiManifest.dependencies).toStrictEqual({ react: 'catalog:' })
    expect(uiManifest.devDependencies).toStrictEqual({
      '@nelsonlaidev/typescript-config': 'catalog:',
      '@types/react': 'catalog:',
      ...(defaults ? { tailwindcss: 'catalog:' } : {}),
      typescript: 'catalog:',
    })
    expect(uiManifest).not.toHaveProperty('engines')
    expect(uiManifest).not.toHaveProperty('packageManager')

    const uiTsconfig = JSON.parse(await readFile(path.join(project, 'packages/ui/tsconfig.json'), 'utf-8')) as {
      compilerOptions: CompilerOptions
    }
    expect(uiTsconfig.compilerOptions.jsxImportSource).toBeUndefined()

    const counter = await readFile(path.join(project, 'packages/ui/src/components/counter.tsx'), 'utf-8')
    expect(counter).toContain("import { useState } from 'react'")
    expect(counter).toContain("import { Button } from './button'")

    const webManifest = JSON.parse(
      await readFile(path.join(project, 'apps/web/package.json'), 'utf-8'),
    ) as Required<PackageManifest>
    expect(webManifest.name).toBe(`${scope}/web`)
    expect(webManifest.dependencies[`${scope}/ui`]).toBe('workspace:*')
    expect(webManifest.dependencies.react).toBe('catalog:')
    expect(webManifest.devDependencies.typescript).toBe('catalog:')
    expect(webManifest.devDependencies['@nelsonlaidev/typescript-config']).toBe('catalog:')
    expect(webManifest.devDependencies['@types/node']).toBe('catalog:')
    expect(webManifest.devDependencies['@types/react']).toBe('catalog:')
    expect(webManifest.devDependencies.tailwindcss).toBeUndefined()
    expect(webManifest.devDependencies['@tailwindcss/vite']).toBe(defaults ? '9.8.7' : undefined)
    expect(webManifest.dependencies.varlock).toBe(defaults ? 'catalog:' : undefined)
    expect(webManifest.devDependencies.vite).toBe('catalog:')
    expect(webManifest).not.toHaveProperty('engines')
    expect(webManifest).not.toHaveProperty('packageManager')

    const workspaceRaw = await readFile(path.join(project, 'pnpm-workspace.yaml'), 'utf-8')
    expect(workspaceRaw).toContain('\nsaveExact: true\n\n')
    expect(workspaceRaw).toContain('\n\ncatalog:\n')
    const workspace = parse(workspaceRaw) as {
      packages: string[]
      saveExact: boolean
      allowBuilds: Record<string, boolean>
      catalog: Record<string, string>
    }
    expect(workspace.packages).toStrictEqual(['apps/*', 'packages/*'])
    expect(workspace.saveExact).toBe(true)
    expect(workspace.allowBuilds).toStrictEqual({
      esbuild: true,
      ...(defaults ? { lightningcss: true, lefthook: true } : {}),
    })
    expect(workspace).not.toHaveProperty('overrides')
    expect(workspace.catalog).toStrictEqual({
      '@nelsonlaidev/typescript-config': '9.8.7',
      '@types/node': '9.8.7',
      '@types/react': '9.8.7',
      react: '9.8.7',
      ...(defaults ? { tailwindcss: '9.8.7' } : {}),
      typescript: generatorPackage.devDependencies.typescript,
      ...(defaults ? { varlock: '9.8.7' } : {}),
      vite: '9.8.7',
    })

    const turbo = JSON.parse(await readFile(path.join(project, 'turbo.json'), 'utf-8')) as {
      tasks: Record<string, { dependsOn?: string[]; outputs?: string[] }>
    }
    expect(turbo.tasks[`${scope}/web#build`]?.outputs).toStrictEqual(['.output/**'])
    expect(Boolean(turbo.tasks['//#typecheck:root'])).toBe(defaults)
    expect(Boolean(turbo.tasks['env:generate'])).toBe(defaults)

    const page = await readFile(path.join(project, 'apps/web/src/routes/_main/index.tsx'), 'utf-8')
    expect(page).toContain(`import { Counter } from '${scope}/ui/components/counter'`)
    expect(page).toContain('<Counter />')
    expect(stdout).toContain('pnpm build')
  },
)

test.each(['@repo', '@acme'])('configures monorepo tooling for scope %s', async (scope) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-mono-tools-'))

  await execa(
    process.execPath,
    [bin, 'demo', '--monorepo', '--scope', scope, '--styling', 'tailwindcss', '--no-git', '--no-install'],
    { cwd: dir.path, env: { PATH: '' } },
  )

  const project = path.join(dir.path, 'demo')
  const oxlintConfig = await readFile(path.join(project, 'oxlint.config.ts'), 'utf-8')
  expect(oxlintConfig).toContain("cwd: './packages/ui'")
  expect(oxlintConfig).toContain("entryPoint: './src/styles/globals.css'")

  const settings = JSON.parse(await readFile(path.join(project, '.vscode/settings.json'), 'utf-8')) as Record<
    string,
    unknown
  >
  expect(settings['tailwindCSS.experimental.configFile']).toStrictEqual({
    'apps/web/src/styles/index.css': 'apps/web/src/**',
    'packages/ui/src/styles/globals.css': 'packages/ui/src/**',
  })

  const css = await readFile(path.join(project, 'apps/web', 'src/styles/index.css'), 'utf-8')
  expect(css).toBe(`@import '${scope}/ui/globals.css';\n\n@source '../**/*.{ts,tsx}';\n`)

  const names = await readFile(path.join(project, '.cspell/names.txt'), 'utf-8')
  expect(names.includes('acme')).toBe(scope === '@acme')

  const techTerms = await readFile(path.join(project, '.cspell/tech-terms.txt'), 'utf-8')
  expect(techTerms).toContain('interruptible')

  const cspell = await readFile(path.join(project, 'cspell.config.yaml'), 'utf-8')
  expect(cspell).toContain('apps/web/src/routeTree.gen.ts')

  const appConfig = await readFile(path.join(project, 'apps/web/vite.config.ts'), 'utf-8')
  expect(appConfig).toContain('tanstackStart()')
})

test.each([
  { scope: '@repo', uiFirst: true },
  { scope: 'zapp', uiFirst: false },
])('orders UI and TanStack Router imports cleanly for scope $scope', async ({ scope, uiFirst }) => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-mono-sort-'))
  await execa(
    process.execPath,
    [bin, 'demo', '--monorepo', '--scope', scope, '--features', '', '--no-git', '--no-install'],
    { cwd: dir.path, env: { PATH: '' } },
  )

  const normalized = normalizeScope(scope)
  const indexRoute = await readFile(path.join(dir.path, 'demo/apps/web/src/routes/_main/index.tsx'), 'utf-8')
  const uiIndex = indexRoute.indexOf(`'${normalized}/ui/components/counter'`)
  const tanstackIndex = indexRoute.indexOf("'@tanstack/react-router'")
  expect(uiIndex).toBeGreaterThan(-1)
  expect(tanstackIndex).toBeGreaterThan(-1)
  expect(uiIndex < tanstackIndex).toBe(uiFirst)
})

test('Git initialization commits a monorepo scaffold even when installation is skipped', async () => {
  await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-mono-git-'))
  const gitConfig = path.join(dir.path, 'gitconfig')
  await writeFile(gitConfig, '[user]\n  name = Generator Test\n  email = test@example.com\n')
  const env = { GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' }
  const cwd = path.join(dir.path, 'demo')

  await execa(process.execPath, [bin, 'demo', '--monorepo', '--git', '--no-install'], {
    cwd: dir.path,
    env,
  })

  const log = await execa('git', ['log', '--format=%s'], { cwd, env })
  expect(log.stdout).toBe('chore: initial commit')
  const files = await execa('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd, env })
  expect(files.stdout.split('\n')).toEqual(
    expect.arrayContaining([
      '.gitignore',
      'apps/web/package.json',
      'packages/ui/src/components/button.tsx',
      'packages/ui/src/components/counter.tsx',
      'pnpm-workspace.yaml',
      'turbo.json',
    ]),
  )
  const status = await execa('git', ['status', '--porcelain'], { cwd, env })
  expect(status.stdout).toBe('')
})

test.each(monorepoVariants)(
  'scaffolds a $label tanstack-start monorepo with Cloudflare Workers runtime',
  async ({ label, args, scope, defaults }) => {
    await using dir = await mkdtempDisposable(path.join(tmpdir(), 'nelsonlai-mono-cf-'))
    const name = `demo-cf-${label}`

    const { stdout } = await execa(
      process.execPath,
      [bin, name, '--runtime', 'cloudflare', '--no-git', '--no-install', ...args],
      { cwd: dir.path, env: { PATH: '' } },
    )

    const project = path.join(dir.path, name)
    const paths = await readdir(project, { recursive: true })
    const files = new Set(paths.map((file) => file.split(path.sep).join('/')))

    expect(files.has('apps/web/cloudflare.config.ts')).toBe(true)
    expect(files.has('cloudflare.config.ts')).toBe(false)
    expect(files.has('.env.schema')).toBe(false)
    expect(files.has('apps/web/.env.schema')).toBe(false)
    expect(files.has('apps/web/src/env.public.ts')).toBe(true)
    expect(files.has('apps/web/.env.example')).toBe(true)

    const rootManifest = JSON.parse(
      await readFile(path.join(project, 'package.json'), 'utf-8'),
    ) as Required<PackageManifest>
    expect(rootManifest.engines.node).toBe('>=24.22.0')
    expect(rootManifest.scripts['env:check']).toBeUndefined()
    expect(rootManifest.scripts['env:generate']).toBeUndefined()

    const webManifest = JSON.parse(
      await readFile(path.join(project, 'apps/web/package.json'), 'utf-8'),
    ) as Required<PackageManifest>
    expect(webManifest.dependencies.nitro).toBeUndefined()
    expect(webManifest.dependencies.varlock).toBeUndefined()
    expect(webManifest.dependencies['@t3-oss/env-core']).toBeUndefined()
    expect(webManifest.dependencies.zod).toBe('9.8.7')
    expect(webManifest.devDependencies['@cloudflare/vite-plugin']).toBe('9.8.7')
    expect(webManifest.devDependencies.cf).toBe('9.8.7')
    expect(webManifest.scripts.deploy).toBeUndefined()

    const cfConfig = await readFile(path.join(project, 'apps/web/cloudflare.config.ts'), 'utf-8')
    expect(cfConfig).toContain(`name: '${name}'`)

    const publicEnvFile = await readFile(path.join(project, 'apps/web/src/env.public.ts'), 'utf-8')
    expect(publicEnvFile).toContain(`VITE_APP_NAME: z.string().min(1).default('${name}')`)
    expect(await readFile(path.join(project, 'apps/web/.env.example'), 'utf-8')).toBe(`VITE_APP_NAME=${name}\n`)

    const rootRoute = await readFile(path.join(project, 'apps/web/src/routes/__root.tsx'), 'utf-8')
    expect(rootRoute).toContain("import { publicEnv } from '@/env.public'")
    expect(rootRoute).toContain('title: publicEnv.VITE_APP_NAME')

    const rootIgnores = await readFile(path.join(project, '.gitignore'), 'utf-8')
    expect(rootIgnores).toContain('!.env.example')

    const workspace = parse(await readFile(path.join(project, 'pnpm-workspace.yaml'), 'utf-8')) as {
      allowBuilds: Record<string, boolean>
      catalog: Record<string, string>
    }
    expect(workspace.allowBuilds.esbuild).toBe(true)
    expect(workspace.allowBuilds.workerd).toBe(true)
    expect(workspace.catalog).not.toHaveProperty('varlock')

    const turbo = JSON.parse(await readFile(path.join(project, 'turbo.json'), 'utf-8')) as {
      tasks: Record<string, { inputs?: string[]; outputs?: string[] }>
    }
    expect(turbo.tasks[`${scope}/web#build`]?.inputs).toStrictEqual(['$TURBO_DEFAULT$', '.env*'])
    expect(turbo.tasks[`${scope}/web#build`]?.outputs).toStrictEqual(['.cloudflare/output/**', '.cloudflare/types/**'])
    expect(turbo.tasks[`${scope}/web#typecheck`]?.inputs).toStrictEqual([
      '$TURBO_DEFAULT$',
      '.cloudflare/types/**/*.d.ts',
    ])
    expect(turbo.tasks['env:generate']).toBeUndefined()
    expect(turbo.tasks['env:check']).toBeUndefined()

    const knipConfig = defaults ? await readFile(path.join(project, 'knip.config.ts'), 'utf-8') : ''
    expect(
      knipConfig.includes("workspaces: {\n    'apps/web': {\n      entry: ['cloudflare.config.ts'],\n    },\n  }"),
    ).toBe(defaults)

    expect(stdout).toContain('pnpm build')
    expect(stdout).not.toContain('pnpm run env:generate')
  },
)
