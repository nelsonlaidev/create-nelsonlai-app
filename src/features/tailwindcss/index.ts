import type { Feature, Framework } from '@/core/feature-resolver'

export const tailwindStylesheets = {
  nextjs: 'src/app/globals.css',
  'tanstack-start': 'src/styles/index.css',
} satisfies Record<Framework, string>

export const tailwindcss: Feature = {
  name: 'tailwindcss',
  vscodeExtension: 'bradlc.vscode-tailwindcss',
  description: 'Style the app with Tailwind CSS',
  scope: 'app',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: false,
  additionalPackages: (framework, _selected, monorepo): Pick<Feature, 'devDependencies'> => {
    const integration = framework === 'nextjs' ? '@tailwindcss/postcss' : '@tailwindcss/vite'
    return {
      devDependencies: monorepo ? { [integration]: 'latest' } : { tailwindcss: 'latest', [integration]: 'latest' },
    }
  },
}
