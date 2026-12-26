import type { Feature } from '@/core/feature-resolver'

export const tailwindcss: Feature = {
  name: 'tailwindcss',
  vscodeExtension: 'bradlc.vscode-tailwindcss',
  description: 'Style the app with Tailwind CSS',
  scope: 'app',
  checked: false,
  devDependencies: { '@tailwindcss/vite': 'latest' },
  additionalDevDependencies: (_selected, monorepo) => (monorepo ? undefined : { tailwindcss: 'latest' }),
}
