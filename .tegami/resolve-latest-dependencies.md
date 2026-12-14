---
packages:
  npm:create-nelsonlai-app: minor
---

### Resolve the latest dependency versions when creating a project

The CLI now looks up the `latest` tag for each selected dependency on npm and writes exact versions to the generated `package.json`. TypeScript stays on 6.0.x.

Creating a project requires network access even with `--no-install`. Set `npm_config_registry` to use a different registry.
