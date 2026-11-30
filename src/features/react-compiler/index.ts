import type { Feature } from '@/core/feature-resolver'

export const reactCompiler: Feature = {
  name: 'react-compiler',
  description: 'Enable automatic memoization with React Compiler',
  frameworks: ['nextjs', 'tanstack-start'],
  checked: true,
  additionalPackages: (framework): Pick<Feature, 'devDependencies'> => {
    switch (framework) {
      case 'nextjs': {
        return { devDependencies: { 'babel-plugin-react-compiler': '1.0.0' } }
      }
      case 'tanstack-start': {
        return { devDependencies: { 'oxc-transform-react': '0.156.0' } }
      }
    }
  },
}
