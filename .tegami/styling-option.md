---
packages:
  npm:create-nelsonlai-app: minor
---

### Add a styling option and make Panda CSS the default

Choose Panda CSS, Tailwind CSS, or no styling framework in the new Styling prompt or with `--styling pandacss`, `--styling tailwindcss`, or `--styling none`. Panda CSS replaces Tailwind CSS as the default for Next.js and TanStack Start, including monorepos.

Existing `--features` lists keep their behavior. For example, `--features tailwindcss,oxlint` still enables Tailwind CSS and Oxlint, while `--features oxlint` alone adds no styling framework.
