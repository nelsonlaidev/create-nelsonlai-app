---
packages:
  npm:create-nelsonlai-app: patch
---

### Simplify router creation in generated projects

Generated projects now import `createRouter` without an alias and return its result directly from `getRouter()`. Router settings and behavior remain unchanged.
