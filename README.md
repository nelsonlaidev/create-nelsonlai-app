# create-nelsonlai-app

Create a TypeScript app with the Next.js App Router or TanStack Start. Choose Panda CSS (default), Tailwind CSS, or no styling framework, then select tools such as Oxlint and GitHub Actions.

You'll need Node.js 24.15.0 or later (24.22.0 or later for Cloudflare Workers) and pnpm to run the generated app.

## Usage

```sh
pnpm create nelsonlai-app my-app
```

Choose your framework, TanStack Start runtime (Nitro or Cloudflare Workers), whether to use a pnpm + Turborepo monorepo (`apps/web` and `packages/ui`), and tools when prompted. Once the CLI installs the dependencies, start the development server in your new project.

```sh
cd my-app
pnpm dev
```

Use `.` in place of `my-app` to create the project in the current directory. The directory must be empty.

### Noninteractive usage

```sh
pnpm create nelsonlai-app my-app --framework tanstack-start --runtime cloudflare --monorepo --scope @repo --styling tailwindcss --features oxlint --git --no-install
```

Use `--styling pandacss`, `--styling tailwindcss`, or `--styling none`. An explicit `--features` list still selects only the listed tools unless you also specify `--styling`. For example, `--features tailwindcss,oxlint` still works, and `--features ""` skips all optional tools and styling.

Panda CSS uses PostCSS in Next.js and the Panda Vite plugin in TanStack Start. The app's `prepare` script runs `panda codegen` during installation. In a monorepo, the app also scans `packages/ui/src` for styles.

With `--no-install`, the CLI prints the remaining setup commands. Run `pnpm create nelsonlai-app --help` for all options and feature names.

## Local development

```sh
pnpm install
pnpm build
pnpm start --help
```

Use `pnpm dev` to rebuild the CLI as you edit and `pnpm test` to run the generator tests.
