---
packages:
  npm:create-nelsonlai-app: patch
---

### Use Varlock's init-only mode for TanStack Start SSR

New TanStack Start projects use the Varlock Vite plugin's default SSR mode. Supply the resolved environment when starting the production server, for example with `varlock run`.
