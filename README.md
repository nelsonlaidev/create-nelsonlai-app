# create-nelsonlai-app

Create a TypeScript app with the Next.js App Router or TanStack Start. Choose which tools to include, such as Tailwind CSS, Oxlint, and GitHub Actions.

You'll need Node.js 24.15.0 or later and pnpm to run the generated app.

## Usage

```sh
pnpm create nelsonlai-app my-app
```

Choose your framework, whether to use a pnpm + Turborepo monorepo (`apps/web` and `packages/ui`), and tools when prompted. Once the CLI installs the dependencies, start the development server in your new project.

```sh
cd my-app
pnpm dev
```

The CLI looks up each selected dependency's `latest` tag on npm and writes exact versions to `package.json` (or `pnpm-workspace.yaml`'s `catalog:` in monorepo mode). TypeScript stays on 6.0.x. Version lookup requires network access even with `--no-install`. Set `npm_config_registry` to use a different registry.

Use `.` in place of `my-app` to create the project in the current directory. The directory must be empty.

### Noninteractive usage

```sh
pnpm create nelsonlai-app my-app --framework tanstack-start --monorepo --scope @repo --features tailwindcss,oxlint --git --no-install
```

With `--no-install`, the CLI prints the remaining setup commands. Run `pnpm create nelsonlai-app --help` for all options and feature names.

## Local development

```sh
pnpm install
pnpm build
pnpm start --help
```

Use `pnpm dev` to rebuild the CLI as you edit and `pnpm test` to run the generator tests.
