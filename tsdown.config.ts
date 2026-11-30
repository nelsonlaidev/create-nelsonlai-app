import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/cli.ts', 'src/plopfile.ts'],
  dts: false,
  unbundle: true,
  fixedExtension: false,
  target: 'node24.4',
})
