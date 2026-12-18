---
packages:
  npm:create-nelsonlai-app: minor
---

### Add Cloudflare Workers runtime option for TanStack Start

Add a `--runtime <name>` CLI option (`nitro` or `cloudflare`, defaulting to `nitro`) and an interactive Runtime prompt when scaffolding TanStack Start apps (single-package or monorepo).

Cloudflare Workers projects configure `cf` (`cloudflare.config.ts`), `@cloudflare/vite-plugin`, `workerd` build approval, Node.js `>=24.22.0`, `.cloudflare/types` in `tsconfig.json`, and `src/env.public.ts` with `.env.example` and Zod for public `VITE_*` environment variables. `varlock` is scoped to the Nitro runtime for now.
