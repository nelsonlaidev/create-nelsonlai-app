import type { Feature } from '@/core/feature-resolver'

export const reactCompiler: Feature = {
  name: 'react-compiler',
  description: 'Enable automatic memoization with React Compiler',
  scope: 'app',
  checked: true,
  devDependencies: { 'oxc-transform-react': 'latest' },
}
