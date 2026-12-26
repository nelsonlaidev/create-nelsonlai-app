---
packages:
  npm:create-nelsonlai-app: patch
---

### Use a strict pnpm catalog for all external monorepo dependencies

Generated monorepos now manage all external dependencies and dev dependencies in `pnpm-workspace.yaml` with `catalogMode: strict` and `unused: prune`. Pinned versions and `workspace:*` references are preserved.
