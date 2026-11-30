import { defineConfig, vitest } from '@nelsonlaidev/oxlint-config'

export default defineConfig({
  overrides: [
    vitest({
      files: ['test/**/*.test.ts'],
    }),
  ],
})
