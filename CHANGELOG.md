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
