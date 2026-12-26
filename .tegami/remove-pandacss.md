---
packages:
  npm:create-nelsonlai-app: minor
---

### Remove Panda CSS support and the `--styling` option

Every generated project now includes Tailwind CSS, even with `--features ""`. Remove `--styling` and its value from existing scripts.
