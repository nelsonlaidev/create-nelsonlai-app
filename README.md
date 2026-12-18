# create-nelsonlai-app

Create a TypeScript app with the Next.js App Router or TanStack Start. Choose which tools to include, such as Tailwind CSS, Oxlint, and GitHub Actions.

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
pnpm create nelsonlai-app my-app --framework tanstack-start --runtime cloudflare --monorepo --scope @repo --features tailwindcss,oxlint --git --no-install
```

With `--no-install`, the CLI prints the remaining setup commands. Run `pnpm create nelsonlai-app --help` for all options and feature names.

## Local development

```sh
pnpm install
pnpm build
pnpm start --help
```

Use `pnpm dev` to rebuild the CLI as you edit and `pnpm test` to run the generator tests.
