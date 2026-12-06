# Architecture

`pabal-store-api-mcp` is a stdio MCP server that exposes App Store Connect and
Google Play Console ASO workflows as tools.

## Layer Map

```text
MCP client
  |
  v
src/index.ts
  |
  v
src/tools/*
  |
  v
src/core/services/* --------- src/core/helpers/*
  |                                  |
  v                                  v
src/core/clients/*            src/packages/configs/*
  |
  v
src/packages/stores/*
  |
  v
App Store Connect API / Google Play Android Publisher API
```

## Dependency Direction

Keep dependencies boring and predictable.

```text
tools -> services -> clients -> stores
      -> configs
      -> helpers
      -> common/errors
```

Rules:

- Tool handlers should not contain raw store API details.
- Services should orchestrate store workflows and return service results.
- Store clients should own SDK/API calls and API-specific lifecycle rules.
- Config packages should own local config, registered apps, and ASO data shapes.
- Shared errors should come from `src/packages/common/errors/*`.

## Tool Entrypoints

`src/index.ts` creates the `McpServer`, defines common schemas, registers tools,
and wraps handlers with logging.

Tool handlers live under:

- `src/tools/auth/`
- `src/tools/apps/`
- `src/tools/aso/`
- `src/tools/creatives/`
- `src/tools/release/`

Tool handlers are responsible for:

- Accepting validated MCP input.
- Resolving app identifiers where needed.
- Loading local config/data where needed.
- Returning MCP content blocks.
- Keeping user-facing result text understandable.

## Service Layer

Services live in `src/core/services/`.

Important services:

- `AppResolutionService`: resolves registered app slugs, bundle IDs, and package
  names.
- `AppStoreService`: App Store-facing workflow orchestration.
- `AppStoreCreativesService`: App Asset Library uploads, standalone review
  submissions, and per-locale creative placements (`creatives-push`,
  `creatives-place`).
- `AppStoreEventsService`: in-app events, their localizations and card /
  details media, and event-only review submissions (`events-pull`,
  `events-push`).
- `AppStoreNominationsService`: featuring nominations (`nominations-pull`,
  `nominations-push`).
- `GooglePlayService`: Google Play-facing workflow orchestration.
- `service-helpers.ts`: shared service result helpers and prerequisite checks.

Services should hide client construction and store-specific orchestration from
tool handlers.

## Store Clients

Store clients live in `src/packages/stores/`.

- `app-store/`: App Store Connect client, auth, generated types, converters.
- `play-store/`: Google Play Android Publisher client, auth, converters.

Store clients own:

- SDK/API calls.
- Request/response conversion.
- Store-specific lifecycle rules.
- Low-level auth verification.

Do not duplicate store API lifecycle knowledge in tool handlers.

## Config and ASO Data

Config packages live in `src/packages/configs/`.

- `secrets-config/`: local credentials and registered apps.
- `aso-config/`: ASO data paths, schemas, locale guards, and utilities.

The server is local-first. Credentials and cached ASO data should stay on the
user's machine.

## Error Handling

Shared error types live in `src/packages/common/errors/`.

Use `AppError` and `ERROR_CODES` when returning service failures. Keep raw SDK
errors at the boundary, then wrap them before they reach tool output when
practical.

## Test Layout

Tests mirror source responsibilities:

- `tests/mcp-tools/`: MCP tool behavior.
- `tests/unit/core/services/`: service orchestration.
- `tests/unit/core/helpers/`: pure helpers.
- `tests/unit/core/clients/`: client factory helpers.
- `tests/unit/packages/stores/`: store client behavior.

Prefer focused tests near the layer that owns the behavior. If a change crosses
tool, service, and client boundaries, add at least one tool-level behavior test
plus focused unit tests for edge cases.
