# Agent Workflow Guide

Use this guide for common repository tasks. Read `ARCHITECTURE.md` first if the
source layout is unfamiliar.

## Add a New MCP Tool

1. Pick the domain under `src/tools/`: `auth`, `apps`, `aso`, or `release`.
2. Add a handler in `src/tools/<domain>/`.
3. Keep input resolution and MCP response formatting in the tool layer.
4. Put workflow logic in `src/core/services/*` if it touches store behavior.
5. Put raw App Store or Google Play API calls in `src/packages/stores/*`.
6. Register the tool in `src/index.ts` with a Zod input schema.
7. Add tests under `tests/unit/` or `tests/mcp-tools/` following nearby files.
8. Run `yarn typecheck` and the relevant tests.

```text
MCP client
  |
  v
src/index.ts registers tool schema
  |
  v
src/tools/<domain>/<tool>.ts
  |
  v
src/core/services/*
  |
  v
src/packages/stores/* or src/packages/configs/*
```

## Update App Store Behavior

- Start in `src/core/services/app-store-service.ts` for workflow behavior.
- Use `src/packages/stores/app-store/client.ts` for App Store Connect API calls.
- Keep App Store API conversion details in `api-converters.ts` where possible.
- Preserve screenshot and app preview behavior unless the change explicitly
  targets media replacement.
- Add or update tests near `tests/unit/core/services/app-store-service.test.ts`
  and `tests/unit/packages/stores/app-store/`.

## Update Google Play Behavior

- Start in `src/core/services/google-play-service.ts` for workflow behavior.
- Use `src/packages/stores/play-store/client.ts` for Android Publisher API calls.
- Respect the edit lifecycle: create edit, mutate inside the edit, commit once,
  and do not retry commit after success.
- Keep API conversion logic in `api-converters.ts` where possible.
- Add or update tests near `tests/unit/core/services/google-play-service.test.ts`
  and `tests/unit/packages/stores/play-store/client.test.ts`.

## Update ASO Pull or Push

- Tool entrypoints live in `src/tools/aso/pull.ts` and `src/tools/aso/push.ts`.
- Local ASO data loading lives in `src/packages/configs/aso-config/`.
- Store-specific push behavior belongs in the service layer.
- Image upload defaults are intentionally conservative:
  - timeout: 10 minutes when image upload is enabled
  - locale batch size: 1 when image upload is enabled
- Check `docs/RELIABILITY.md` before changing screenshot upload behavior.

## Update Release Notes

- Tool entrypoints live in `src/tools/release/`.
- Shared version lookup logic lives in `src/core/workflows/version-info.ts`.
- Translation helper logic lives in
  `src/core/helpers/translate-release-notes.ts`.
- Store-specific release note updates belong in the service layer.
- Test partial failures, unsupported locales, and empty note sets.

## Update Auth or App Registration

- Secrets config lives in `src/packages/configs/secrets-config/`.
- Registered app config lives in
  `src/packages/configs/secrets-config/registered-apps.ts`.
- App resolution lives in `src/core/services/app-resolution-service.ts`.
- Keep credential paths local. Do not add behavior that sends credentials or
  cached ASO data outside the user's machine.

## Release and Publish Reminders

- Local development uses `yarn`.
- Build output is published from `dist/src` and `bin`.
- `prepublishOnly` runs `yarn build`.
- MCP clients configured with `npx -y pabal-store-api-mcp` use the published
  package, not local source changes.
- To test unpublished source through an MCP client, point the client config at a
  local build or run the dev command directly.
