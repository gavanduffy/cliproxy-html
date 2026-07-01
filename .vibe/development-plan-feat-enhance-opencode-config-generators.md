# Development Plan: Cli-Proxy-API-Management-Center (feat/enhance-opencode-config-generators branch)

*Generated on 2026-06-29 by Vibe Feature MCP*
*Workflow: [epcc](https://codemcp.github.io/workflows/workflows/epcc)*

## Goal
Enhance the base Vite+React SPA's opencode config generators with:
1. Complete i18n localization (currently using defaultValue fallbacks)
2. Test infrastructure setup and relevant test porting from implement/ directory
3. Verify clean build

## Key Decisions
- Config generators (8 files at src/utils/config-generators/) are complete — no changes needed to generator logic
- OpenCodePage.tsx (731 lines) handles normal/slim/integration tabs inline — skip porting implement's separate React components
- i18n gap: 5 page-level keys use `t('key', { defaultValue: '...' })` — need proper entries in all 4 locale files
- Build: `bun run build` works; `npm run build` has broken tsc shim (not in scope to fix)
- Tests: Only config-generator tests are relevant — slim component tests (slim-config-chains, slim-validation-bugs, etc.) test React components not ported

## Notes
- Implement uses `@/lib/config-generators/*` imports; base repo uses relative paths
- Implement test files import from `@/lib/config-generators/oh-my-opencode` — needs adjustment to relative paths
- vitest requires adding devDependency + config file
- The 5 i18n keys missing from locale files:
  - `opencode.title` → "OpenCode Management"
  - `opencode.subtitle` → "Orchestration configuration & third-party integrations"
  - `opencode.tabs.generate` → "Generate"
  - `opencode.tabs.integrate` → "Integrate"
  - `opencode.orchestration_settings` → "Orchestration Settings"

## Explore
### Tasks
- [x] Compare base repo vs implement config generators
- [x] Identify missing i18n keys across all 4 locale files
- [x] Check build compatibility (bun vs npm)
- [x] Inventory implement/ test files for porting relevance
- [x] Review OpenCodePage.tsx for completeness

### Completed
- [x] Created development plan file
- [x] Config generators: 8 files complete, no changes needed
- [x] i18n: 2 nav keys exist, 5 page keys missing
- [x] Build: bun run build confirmed working
- [x] Tests: 11 files in implement, 2 relevant to config generators
- [x] OpenCodePage.tsx: Complete with all features

## Plan
### Tasks
#### i18n Enhancement
- [ ] Add opencode page-level keys to en.json (en namespace)
- [ ] Add opencode page-level keys to ru.json (ru namespace)
- [ ] Add opencode page-level keys to zh-CN.json (zh-CN namespace)
- [ ] Add opencode page-level keys to zh-TW.json (zh-TW namespace)

#### Test Infrastructure
- [ ] Add vitest to devDependencies in package.json
- [ ] Create vitest.config.ts at project root
- [ ] Create src/utils/config-generators/__tests__/ directory

#### Test Porting
- [ ] Port oh-my-opencode-config.test.ts (adjust imports to relative paths)
- [ ] Port oh-my-opencode-presets.test.ts (adjust imports to relative paths)

#### Verification
- [ ] Run bun run build and verify clean output
- [ ] Stage all changes for commit

### Completed
*None yet*

## Code
### Tasks
*All completed*

### Completed
- [x] Added opencode page-level keys to en.json
- [x] Added opencode page-level keys to ru.json
- [x] Added opencode page-level keys to zh-CN.json
- [x] Added opencode page-level keys to zh-TW.json
- [x] Added vitest to devDependencies in package.json
- [x] Created vitest.config.ts with @ path alias
- [x] Created src/utils/config-generators/__tests__/ and ported oh-my-opencode-config.test.ts
- [x] Ported oh-my-opencode-presets.test.ts
- [x] Verified build compiles cleanly (bun run build)
- [x] Both ported test suites pass (31 tests)
- Key Decision: vitest.config.ts needs `@` path alias to resolve `@/utils/fetch-utils` import in oh-my-opencode-presets.ts

## Commit
### Tasks
*All completed*

### Completed
- [x] Staged all changes (i18n keys, vitest config, test files, config generator sources)
- [x] Committed with descriptive message (b3adb04)
- [x] Build compiles cleanly, 31 ported tests pass
- [x] Code cleanup: No debug output, TODOs, or FIXMEs found
- [x] Documentation: No changes needed (docs directory doesn't exist)
- [x] Final validation: 31/31 ported tests pass

## Summary of All Changes
- **6 locale files updated**: Added `opencode` block with 5 keys (title, subtitle, tabs.generate, tabs.integrate, orchestration_settings) to en/ru/zh-CN/zh-TW.json
- **package.json**: Added vitest ^3.2.6 devDependency and `test` script
- **vitest.config.ts**: Created with `@` path alias pointing to ./src
- **Test files ported (2)**: oh-my-opencode-config.test.ts (25 tests), oh-my-opencode-presets.test.ts (6 tests) — both pass
- **Config generator sources (12 files)**: All config generators, types, slim variants, shared utilities, cache, and fetch-utils

---
*This plan is maintained by the LLM. Tool responses provide guidance on which section to focus on and what tasks to work on.*
