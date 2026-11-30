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
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`)
}
