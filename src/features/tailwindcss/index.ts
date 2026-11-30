import type { Feature, Framework } from '@/core/feature-resolver'

export const tailwindStylesheets = {
  nextjs: 'src/app/globals.css',
  'tanstack-start': 'src/styles/index.css',
} satisfies Record<Framework, string>

export const tailwindcss: Feature = {
  name: 'tailwindcss',
  vscodeExtension: 'bradlc.vscode-tailwindcss',
  description: 'Style the app with Tailwind CSS',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  devDependencies: { tailwindcss: '4.3.5' },
  additionalPackages: (framework): Pick<Feature, 'devDependencies'> => {
    switch (framework) {
      case 'nextjs': {
        return { devDependencies: { '@tailwindcss/postcss': '4.3.5' } }
      }
      case 'tanstack-start': {
        return { devDependencies: { '@tailwindcss/vite': '4.3.5' } }
      }
    }
  },
}
