---
packages:
  npm:create-nelsonlai-app: patch
---

### Keep the Varlock schema in the web app

Generated monorepos with Varlock now include only `apps/web/.env.schema`. You can still run `pnpm env:check` and `pnpm env:generate` from the workspace root.
