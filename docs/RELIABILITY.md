# Reliability

This file records pitfalls that are easy for coding agents to reintroduce.
Read it before touching MCP logging, store API clients, ASO image upload, release
notes, or publishing.

## MCP Stdout Must Stay JSON-RPC

The server communicates with MCP clients over stdio. Stdout is reserved for
JSON-RPC messages.

Rules:

- Do not use `console.log` for diagnostics.
- Do not use `console.info` for diagnostics.
- Use `console.error` for logs.
- Keep the redirect in `src/index.ts` unless a safer replacement exists.

Why it matters:

Strict MCP clients can fail if ordinary logs corrupt stdout.

## Google Play Edit Lifecycle

Google Play changes happen inside edit sessions.

```text
create edit -> mutate listings/images/tracks -> commit edit -> edit is gone
```

Important rule:

- Do not retry `edits.commit` after a successful commit.

Prior learning:

- Google Play edits are deleted after successful commit, so gaxios retries on
  `edits.commit` can surface false "This Edit has been deleted" errors.
  `commitEdit` should pass `retry: false`.

Impact:

Users can see a failed MCP result even though the store update actually
succeeded. Bad. That creates duplicate manual work and makes agents chase a fake
failure.

## App Store Screenshots and App Previews

Screenshot replacement must not accidentally delete app previews/videos.

Before changing screenshot behavior, check:

- `src/core/helpers/screenshot-helpers.ts`
- `src/core/services/app-store-service.ts`
- `src/packages/stores/app-store/client.ts`
- `tests/unit/packages/stores/app-store/client-screenshots.test.ts`

If the requested behavior is "replace screenshots", preserve non-screenshot
media unless the user explicitly asks to remove it.

## Image Upload Defaults

`aso-push` uses conservative defaults when image upload is enabled:

- image upload timeout: 10 minutes
- image locale batch size: 1

These defaults reduce store API flakiness and make failures easier to isolate.
If you change them, document the reason and update tests.

## Local Credentials and ASO Data

The package is local-first.

Credentials and registered app data live under the user's local config
directory, normally `~/.config/pabal-mcp`.

Do not add behavior that sends credentials, service account JSON, private keys,
or cached ASO data to any external service beyond the App Store Connect and
Google Play APIs the user explicitly configures.

## Published Package vs Local Source

Many MCP clients run this package with:

```bash
npx -y pabal-store-api-mcp
```

That uses the published package. Local source or `dist` changes are not used
unless the MCP config points at a local build or the package has been published.

Before claiming an MCP behavior is fixed for users, check whether the fix has
been published or whether the user's MCP config runs local source.

## Release Risk Checklist

Before release or publish work:

- Run `yarn build`.
- Confirm the package version in `package.json`.
- Confirm `files` includes the built output and `bin`.
- Confirm `bin/pabal-store-api-mcp.js` still points at the built server.
- Remember `prepublishOnly` runs `yarn build`.

## App Asset Library (creatives-push)

The asset library endpoints are not in appstore-connect-sdk. They go through
`AppStoreClient.requestJson`, typed by `generated-types.ts` (regenerated from
Apple's OpenAPI spec 4.5.1 with openapi-typescript).

Rules:

- Pass request bodies as objects. The SDK runs `JSON.stringify` on the body, so
  a pre-serialized string is encoded twice.
- Placements are immutable. Replacing a creative is delete placement, then
  create placement; the asset stays in the library.
- An asset with placements cannot be deleted. Delete placements first.
- Read specs and placement groups from `appAssetLibraryRefData` at runtime.
  Apple's docs say not to hard-code them.
- Commit with `uploaded: true` only. There is no checksum; Apple checks the
  received bytes against the reserved `fileSize`.
- `sdk.request` throws its own bundled `ResponseError`, not the class
  `handleSdkError` checks. `requestJson` reads the response itself so status
  and body reach the error message.
- A standalone review submission is always newly created. Reusing an open
  draft submission would also submit whatever else it holds.
- On a live version, `creatives-place` only accepts `APPROVED` assets.
- The first live run of a new publishing path should be attended. Use
  `dryRun` first.

## In-App Events and Featuring Nominations

Both go through `AppStoreClient.requestJson` like the asset library
(`app-events.ts`, `nominations.ts`).

Rules:

- Both tools save drafts by default. `submit: true` is the only path that
  sends anything to Apple (App Review for events, the editorial team for
  nominations); neither can be pulled back by the tool.
- An event review submission is always newly created, for the same reason as
  creatives: an open draft submission may hold a version or other items.
- `events-push` does not submit when any localization or media upload failed.
- A media slot (`EVENT_CARD`, `EVENT_DETAILS_PAGE`) holds one image or one
  video. Uploading a new file deletes the slot's old media first.
- Matching by `referenceName` skips `PAST` and `ARCHIVED` events, so a yearly
  event with the same name creates a new event.
- Creating an event can create the primary locale's localization with it.
  Localizations are re-read after create and upserted by locale.
- `GET /v1/nominations` requires `filter[state]`, and it takes one value; a
  comma list returns 400. List each state separately.
- Omitted schedule territories mean every territory from `/v1/territories`.
