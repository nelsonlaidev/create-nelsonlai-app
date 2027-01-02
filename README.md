# create-nelsonlai-app

Create a TypeScript app with TanStack Start, Nitro, and Tailwind CSS. Select tools such as Oxlint and GitHub Actions.

You'll need Node.js 24.15.0 or later and pnpm to run the generated app.

## Usage

```sh
pnpm create nelsonlai-app my-app
```

Choose a project layout and your tools when prompted. The pnpm and Turborepo monorepo layout includes `apps/web` and `packages/ui`. Once the CLI installs the dependencies, start the development server in your new project.

```sh
cd my-app
pnpm dev
```

Use `.` in place of `my-app` to create the project in the current directory. The directory must be empty.

### Run a production build

In either layout, run these commands from the generated project root to build the app and start the Nitro server.

```sh
pnpm build
pnpm start
```

If you selected Varlock, `pnpm start` loads and validates the web app's environment before starting the server.

### Noninteractive usage

```sh
pnpm create nelsonlai-app my-app --monorepo --scope @repo --features oxlint --git --no-install
```

Every project includes Tailwind CSS. Use `--features` to select optional tools or `--features ""` to skip them all.

With `--no-install`, the CLI prints the remaining setup commands. Run `pnpm create nelsonlai-app --help` for all options and feature names.

## Local development

```sh
pnpm install
pnpm build
pnpm start --help
```

Use `pnpm dev` to rebuild the CLI as you edit and `pnpm test` to run the generator tests.
