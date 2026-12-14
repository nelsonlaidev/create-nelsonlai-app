import type { Feature } from '@/core/feature-resolver'

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import generatorPackage from '../../package.json' with { type: 'json' }

export type PackageManifest = Pick<Feature, 'dependencies' | 'devDependencies' | 'scripts'> & {
  name?: string
  type?: string
  engines?: { node?: string }
  packageManager?: string
}

export async function mergePackageJson(directory: string, features: Feature[]) {
  const file = path.join(directory, 'package.json')
  const manifest = JSON.parse(await readFile(file, 'utf-8')) as PackageManifest
  manifest.engines ??= {}
  manifest.engines.node ??= '>=24.15.0'
  manifest.packageManager ??= generatorPackage.packageManager
  manifest.scripts ??= {}
  manifest.scripts.typecheck ??= 'tsc --noEmit'
  for (const feature of features) {
    if (feature.packageType) {
      if (manifest.type && manifest.type !== feature.packageType) {
        throw new Error(`Cannot add ${feature.name}: its config requires package.json type "${feature.packageType}".`)
      }
      manifest.type = feature.packageType
    }
    for (const field of ['dependencies', 'devDependencies', 'scripts'] as const) {
      for (const [key, value] of Object.entries(feature[field] ?? {})) {
        const entries = (manifest[field] ??= {})
        if (Object.hasOwn(entries, key) && entries[key] !== value) {
          throw new Error(`Cannot add ${feature.name}: package.json already defines ${field}.${key}.`)
        }
        entries[key] = value
      }
    }
  }
  const packages = [manifest.dependencies, manifest.devDependencies]
  const names = new Set(
    packages.flatMap((entries) => Object.keys(entries ?? {}).filter((name) => entries?.[name] === 'latest')),
  )
  await Promise.all(
    [...names].map(async (name) => {
      const version = await resolveLatestVersion(name)
      for (const entries of packages) {
        if (entries?.[name] === 'latest') entries[name] = version
      }
    }),
  )
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

async function resolveLatestVersion(name: string) {
  const registry = process.env.npm_config_registry ?? 'https://registry.npmjs.org'
  try {
    const response = await fetch(`${registry.replace(/\/$/, '')}/${name.replace('/', '%2f')}/latest`, {
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const { version } = (await response.json()) as { version?: unknown }
    const exactVersion = /^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?(?:\+[a-z0-9.-]+)?$/i
    if (typeof version !== 'string' || !exactVersion.test(version)) {
      throw new Error('Expected an exact version from the registry.')
    }
    return version
  } catch (error) {
    throw new Error(`Cannot resolve ${name}@latest: ${String(error)}`, { cause: error })
  }
}
