# Agent Guide

This repository is a TypeScript MCP server for App Store Connect and Google
Play Console ASO workflows.

`AGENTS.md` is a map, not the manual. Start here, then read the focused docs
below before editing.

## Start Here

- Architecture map: `docs/ARCHITECTURE.md`
- Common agent workflows: `docs/AGENT_GUIDE.md`
- Quality bar and validation: `docs/QUALITY.md`
- Reliability pitfalls: `docs/RELIABILITY.md`
- Planning conventions: `docs/PLANS.md`
- Durable design decisions: `docs/design-docs/index.md`
- User docs: `docs/en-US/` and `docs/ko-KR/`

## Package Manager

- Use `yarn` for project commands.
- Do not use `npm` for local development commands.
- The package is still distributed through npm. That is different from using
  npm as the local package manager.

## Repository Shape

```text
src/index.ts                    MCP server setup and tool registration
src/tools/*                     MCP tool handlers and response formatting
src/core/services/*             Store-facing workflows and orchestration
src/core/helpers/*              Shared formatting, screenshots, registration
src/core/clients/*              Client factory boundaries
src/packages/stores/*           App Store and Google Play API clients
src/packages/configs/*          Local secrets, registered apps, ASO data
src/packages/common/errors/*    Shared error types and status mappings
tests/*                         Unit and MCP tool behavior tests
docs/*                          Repository knowledge base and user docs
```

## Editing Rules

- Keep changes scoped to the requested behavior.
- Prefer existing service/helper/client boundaries over new abstractions.
- Add new MCP tools in `src/tools/<domain>/`, then register them in
  `src/index.ts`.
- Keep store SDK details inside `src/packages/stores/*`.
- Keep orchestration in `src/core/services/*`.
- Keep MCP response formatting near tool handlers or shared format helpers.
- Avoid `any` in new code. If third-party APIs force it, isolate it at the
  boundary and document why.
- Use structured errors from `src/packages/common/errors/*` where practical.

## MCP Stdout Rule

MCP stdio clients require stdout to remain valid JSON-RPC.

- Do not write logs with `console.log` or `console.info`.
- Send diagnostics to stderr with `console.error`.
- `src/index.ts` already redirects `console.log` and `console.info` to stderr
  to protect strict MCP clients.

## Validation

Run the narrowest useful checks after changes:

```bash
yarn format:check
yarn typecheck
yarn test
yarn build
```

For docs-only changes, `yarn format:check` is usually enough. If TypeScript
files changed, run `yarn typecheck` and the relevant tests. Before publishing,
run `yarn build`.

## Known Pitfalls

Read `docs/RELIABILITY.md` before touching store API clients, screenshot upload,
release notes, MCP logging, or package publishing.

High-risk examples:

- Google Play edits are deleted after commit. Retrying `edits.commit` can
  surface false "This Edit has been deleted" errors.
- Local source changes do not affect MCP clients that run
  `npx -y pabal-store-api-mcp` until the package is published or the MCP config
  points at a local build.
- App Store screenshot updates must preserve app previews/videos unless the
  requested behavior explicitly changes that.

## Documentation Rule

If you change architecture, release behavior, validation expectations, or a
known failure mode, update the matching `docs/` file in the same change.
