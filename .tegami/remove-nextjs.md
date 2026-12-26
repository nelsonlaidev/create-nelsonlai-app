---
packages:
  npm:create-nelsonlai-app: minor
---

### Remove Next.js support and the `--framework` option

The CLI now creates only TanStack Start projects and skips the framework prompt. It rejects the `--framework` option, so remove `--framework tanstack-start` from existing scripts.

Nitro remains the default runtime. To use Cloudflare Workers, select it in the Runtime prompt or pass `--runtime cloudflare`.
