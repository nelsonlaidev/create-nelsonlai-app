---
packages:
  npm:create-nelsonlai-app: patch
---

### Add TanStack Devtools to TanStack Start template

Include `@tanstack/devtools-vite`, `@tanstack/react-devtools`, and `@tanstack/react-router-devtools` in `devDependencies`, enable `devtools()` in `vite.config.ts`, and render `<TanStackDevtools />` with `TanStackRouterDevtoolsPanel` in `src/routes/__root.tsx`.
