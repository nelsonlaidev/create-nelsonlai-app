import type { Feature } from '@/core/feature-resolver'

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { maxSatisfying, valid } from 'semver'

import generatorPackage from '../../package.json' with { type: 'json' }

export type PackageManifest = Pick<Feature, 'dependencies' | 'devDependencies' | 'scripts'> & {
  name?: string
  type?: string
  engines?: { node?: string }
  packageManager?: string
}

const monorepoCatalogPackages = new Set([
  '@nelsonlaidev/typescript-config',
  '@types/node',
  '@types/react',
  'react',
  'tailwindcss',
  'typescript',
  'varlock',
  'vite',
])

async function readManifest(file: string): Promise<PackageManifest> {
  return JSON.parse(await readFile(file, 'utf-8')) as PackageManifest
}

export async function mergePackageJson(directory: string, features: Feature[], options?: { nodeEngine?: string }) {
  const file = path.join(directory, 'package.json')
  const manifest = await readManifest(file)
  applyFeatures(manifest, features, { rootMetadata: true, defaultTypecheck: true, nodeEngine: options?.nodeEngine })
  await resolveManifestVersions([manifest])
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

export async function mergeMonorepoPackageJsons(
  directory: string,
  features: Feature[],
  options?: { nodeEngine?: string },
) {
  const rootFile = path.join(directory, 'package.json')
  const webFile = path.join(directory, 'apps/web/package.json')
  const uiFile = path.join(directory, 'packages/ui/package.json')

  const [root, web, ui] = await Promise.all([readManifest(rootFile), readManifest(webFile), readManifest(uiFile)])

  const rootFeatures = features.filter(({ scope }) => scope === 'root')
  const appFeatures = features.filter(({ scope }) => scope === 'app')

  applyFeatures(root, rootFeatures, { rootMetadata: true, nodeEngine: options?.nodeEngine })
  for (const feature of appFeatures) {
    mergeField(root, 'scripts', feature.monorepoRootScripts, feature.name)
  }
  applyFeatures(web, appFeatures, { defaultTypecheck: true })

  const catalog = await resolveManifestVersions([root, web, ui], monorepoCatalogPackages)

  await Promise.all([
    writeFile(rootFile, `${JSON.stringify(root, null, 2)}\n`),
    writeFile(webFile, `${JSON.stringify(web, null, 2)}\n`),
    writeFile(uiFile, `${JSON.stringify(ui, null, 2)}\n`),
  ])

  return { root, web, ui, catalog }
}

function mergeField(
  manifest: PackageManifest,
  field: 'dependencies' | 'devDependencies' | 'scripts',
  entries: Record<string, string> | undefined,
  featureName: string,
) {
  if (!entries) return
  const target = (manifest[field] ??= {})
  for (const [key, value] of Object.entries(entries)) {
    if (Object.hasOwn(target, key) && target[key] !== value) {
      throw new Error(`Cannot add ${featureName}: package.json already defines ${field}.${key}.`)
    }
    target[key] = value
  }
}

function applyFeatures(
  manifest: PackageManifest,
  features: Feature[],
  options: { rootMetadata?: boolean; defaultTypecheck?: boolean; nodeEngine?: string } = {},
) {
  if (options.rootMetadata) {
    manifest.engines ??= {}
    manifest.engines.node ??= options.nodeEngine ?? '>=24.15.0'
    manifest.packageManager ??= generatorPackage.packageManager
  }
  if (options.defaultTypecheck) {
    manifest.scripts ??= {}
    manifest.scripts.typecheck ??= 'tsc --noEmit'
  }
  for (const feature of features) {
    if (feature.packageType) {
      if (manifest.type && manifest.type !== feature.packageType) {
        throw new Error(`Cannot add ${feature.name}: its config requires package.json type "${feature.packageType}".`)
      }
      manifest.type = feature.packageType
    }
    for (const field of ['dependencies', 'devDependencies', 'scripts'] as const) {
      mergeField(manifest, field, feature[field], feature.name)
    }
  }
}

async function resolveManifestVersions(manifests: PackageManifest[], catalogPackages?: ReadonlySet<string>) {
  const entries = manifests.flatMap((manifest) =>
    (['dependencies', 'devDependencies'] as const).flatMap((field) => {
      const dependencies = manifest[field]
      return dependencies ? [dependencies] : []
    }),
  )
  const catalog: Record<string, string> = {}
  const toResolve = new Set<string>()

  for (const dependencies of entries) {
    for (const [name, value] of Object.entries(dependencies)) {
      if (catalogPackages?.has(name)) {
        if (value !== 'latest' && value !== 'catalog:') {
          if (Object.hasOwn(catalog, name) && catalog[name] !== value) {
            throw new Error(`Conflicting catalog versions for ${name}: ${catalog[name]} and ${value}.`)
          }
          catalog[name] = value
        }
      } else if (value === 'latest') {
        toResolve.add(name)
      }
    }
  }

  if (catalogPackages) {
    for (const dependencies of entries) {
      for (const name of Object.keys(dependencies)) {
        if (catalogPackages.has(name) && !Object.hasOwn(catalog, name)) {
          toResolve.add(name)
        }
      }
    }
  }

  // Match pnpm 12’s default minimumReleaseAge across the entire project.
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  const resolved = new Map(
    await Promise.all([...toResolve].map(async (name) => [name, await resolveLatestVersion(name, cutoff)] as const)),
  )

  for (const dependencies of entries) {
    for (const [name, value] of Object.entries(dependencies)) {
      if (catalogPackages?.has(name)) {
        if (!Object.hasOwn(catalog, name)) {
          const version = resolved.get(name)
          if (version) catalog[name] = version
        }
        dependencies[name] = 'catalog:'
      } else if (value === 'latest') {
        const version = resolved.get(name)
        if (version) dependencies[name] = version
      }
    }
  }

  return Object.fromEntries(Object.entries(catalog).toSorted(([a], [b]) => a.localeCompare(b)))
}

async function resolveLatestVersion(name: string, cutoff: number) {
  const registry = process.env.npm_config_registry ?? 'https://registry.npmjs.org'
  try {
    const response = await fetch(`${registry.replace(/\/$/, '')}/${name.replace('/', '%2f')}`, {
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const metadata = (await response.json()) as {
      'dist-tags'?: { latest?: string }
      versions?: Record<string, unknown>
      time?: Record<string, string>
    }
    const latest = metadata['dist-tags']?.latest
    if (!latest || !valid(latest)) throw new Error('Expected an exact version from the registry.')

    const eligible = Object.keys(metadata.versions ?? {}).filter((version) => {
      const published = metadata.time?.[version]
      return typeof published === 'string' && Date.parse(published) <= cutoff
    })
    if (eligible.includes(latest)) return latest

    const fallback = maxSatisfying(eligible, `<${latest}`)
    if (!fallback) throw new Error('No eligible version has been published for at least 24 hours.')
    return fallback
  } catch (error) {
    throw new Error(`Cannot resolve ${name}@latest: ${String(error)}`, { cause: error })
  }
}
