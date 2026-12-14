---
packages:
  npm:create-nelsonlai-app: patch
---

### Respect pnpm's default minimum release age

When a dependency's `latest` version is less than 24 hours old, the CLI now selects the highest eligible earlier version. This prevents the CLI from pinning versions that pnpm 12 would reject during installation.
