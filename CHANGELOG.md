## create-nelsonlai-app@0.7.2

### Restore scroll positions instantly in generated projects

Generated projects now set `scrollRestorationBehavior` to `'instant'` so the router restores scroll positions without animation.

### Keep the Varlock schema in the web app

Generated monorepos with Varlock now include only `apps/web/.env.schema`. You can still run `pnpm env:check` and `pnpm env:generate` from the workspace root.

### Add a production start script to generated projects

Run `pnpm build` followed by `pnpm start` from the project root to serve the Nitro build in either layout. Projects with Varlock load and validate the web app's environment at startup.

### Simplify router creation in generated projects

Generated projects now import `createRouter` without an alias and return its result directly from `getRouter()`. Router settings and behavior remain unchanged.

## create-nelsonlai-app@0.7.1

### Use a strict pnpm catalog for all external monorepo dependencies

Generated monorepos now manage all external dependencies and dev dependencies in `pnpm-workspace.yaml` with `catalogMode: strict` and `unused: prune`. Pinned versions and `workspace:*` references are preserved.

## create-nelsonlai-app@0.7.0

### Remove Cloudflare Workers support and the `--runtime` option

Generated projects now always use Nitro. Remove `--runtime nitro` from existing scripts.

### Remove Next.js support and the `--framework` option

The CLI now scaffolds TanStack Start projects without a framework prompt. Remove `--framework tanstack-start` from existing scripts.

### Remove Panda CSS support and the `--styling` option

Every generated project now includes Tailwind CSS, even with `--features ""`. Remove `--styling` and its value from existing scripts.

## create-nelsonlai-app@0.6.0

### Add a styling option and make Panda CSS the default

Choose Panda CSS, Tailwind CSS, or no styling framework in the new Styling prompt or with `--styling pandacss`, `--styling tailwindcss`, or `--styling none`. Panda CSS replaces Tailwind CSS as the default for Next.js and TanStack Start, including monorepos.

Existing `--features` lists keep their behavior. For example, `--features tailwindcss,oxlint` still enables Tailwind CSS and Oxlint, while `--features oxlint` alone adds no styling framework.

## create-nelsonlai-app@0.5.0

### Add Cloudflare Workers runtime option for TanStack Start

Add a `--runtime <name>` CLI option (`nitro` or `cloudflare`, defaulting to `nitro`) and an interactive Runtime prompt when scaffolding TanStack Start apps (single-package or monorepo).

Cloudflare Workers projects configure `cf` (`cloudflare.config.ts`), `@cloudflare/vite-plugin`, `workerd` build approval, Node.js `>=24.22.0`, `.cloudflare/types` in `tsconfig.json`, and `src/env.public.ts` with `.env.example` and Zod for public `VITE_*` environment variables. `varlock` is scoped to the Nitro runtime for now.

### Allow Lefthook build scripts by default

Set `allowBuilds.lefthook` to `true` in the generated `pnpm-workspace.yaml` when the Lefthook feature is enabled.

## create-nelsonlai-app@0.4.0

### Respect pnpm's default minimum release age

When a dependency's `latest` version is less than 24 hours old, the CLI now selects the highest eligible earlier version. This prevents the CLI from pinning versions that pnpm 12 would reject during installation.

### Add a monorepo scaffolding option

Add `--monorepo` / `--no-monorepo` and `--scope <name>` options (default `@repo`) along with corresponding interactive prompts to scaffold a pnpm and Turborepo monorepo for Next.js or TanStack Start.

Monorepo projects include `apps/web`, a shared `packages/ui` workspace exporting `Button` and `Counter` components (plus base styles when Tailwind CSS is enabled), `turbo.json`, and a pnpm `catalog:` for shared dependencies in `pnpm-workspace.yaml`.

## create-nelsonlai-app@0.3.0

### Resolve the latest dependency versions when creating a project

The CLI now looks up the `latest` tag for each selected dependency on npm and writes exact versions to the generated `package.json`. TypeScript stays on 6.0.x.

Creating a project requires network access even with `--no-install`. Set `npm_config_registry` to use a different registry.

## create-nelsonlai-app@0.2.2

### Add TanStack Devtools to TanStack Start template

Include `@tanstack/devtools-vite`, `@tanstack/react-devtools`, and `@tanstack/react-router-devtools` in `devDependencies`, enable `devtools()` in `vite.config.ts`, and render `<TanStackDevtools />` with `TanStackRouterDevtoolsPanel` in `src/routes/__root.tsx`.

### Add Nitro Vite plugin to TanStack Start template

Include `nitro` in `dependencies` and enable `nitro()` from `nitro/vite` in the generated TanStack Start `vite.config.ts` template.

## create-nelsonlai-app@0.2.1

### Default Varlock schema variables to required and sensitive

Add `# @defaultRequired=true` and `# @defaultSensitive=true` to the generated `.env.schema` template.

## create-nelsonlai-app@0.2.0

### Create an initial commit in generated projects

With Git enabled, the generator creates a `chore: initial commit` after setup, including the lockfile when dependencies are installed. With `--no-install`, it commits the scaffold immediately.

### Use Varlock's init-only mode for TanStack Start SSR

New TanStack Start projects use the Varlock Vite plugin's default SSR mode. Supply the resolved environment when starting the production server, for example with `varlock run`.

## create-nelsonlai-app@0.1.0

### Scaffold a Next.js or TanStack Start project

Run `pnpm create nelsonlai-app` to generate a TypeScript project. Choose a framework and development tools interactively, or pass a project directory and flags for a noninteractive setup.
