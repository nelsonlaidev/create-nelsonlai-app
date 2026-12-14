---
packages:
  npm:create-nelsonlai-app: minor
---

### Add a monorepo scaffolding option

Add `--monorepo` / `--no-monorepo` and `--scope <name>` options (default `@repo`) along with corresponding interactive prompts to scaffold a pnpm and Turborepo monorepo for Next.js or TanStack Start.

Monorepo projects include `apps/web`, a shared `packages/ui` workspace exporting `Button` and `Counter` components (plus base styles when Tailwind CSS is enabled), `turbo.json`, and a pnpm `catalog:` for shared dependencies in `pnpm-workspace.yaml`.
