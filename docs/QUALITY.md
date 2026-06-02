# Quality

The quality bar is simple: changes should be easy for a future tired maintainer
or coding agent to understand, verify, and safely extend.

## Validation Commands

Use the narrowest useful checks for the change.

```bash
yarn format:check
yarn typecheck
yarn test
yarn build
```

Guidance:

- Docs-only changes: run `yarn format:check`.
- TypeScript changes: run `yarn typecheck` and relevant tests.
- Store client or service changes: run the relevant unit tests and then
  `yarn test` when practical.
- Publish-facing changes: run `yarn build`.

## Code Quality Rules

- Prefer explicit code over clever code.
- Keep MCP tool handlers thin.
- Keep store workflow orchestration in services.
- Keep raw store API calls in store clients.
- Prefer existing helpers before adding new ones.
- Avoid `any` in new code. If a third-party SDK forces it, isolate the `any` at
  the boundary.
- Use Zod schemas for MCP tool inputs in `src/index.ts`.
- Use `AppError` and `ERROR_CODES` for service-level failures where practical.
- Keep logs on stderr, never stdout.

## Test Expectations

New MCP tools should cover:

- Valid input.
- Missing or invalid identifiers.
- Missing local config or ASO data where relevant.
- Store-specific success path.
- Store-specific failure path.
- User-facing MCP text for important errors.

Store API behavior changes should cover:

- Empty API responses.
- Unsupported locales.
- Partial failures.
- Timeout or retry-sensitive behavior.
- Store-specific lifecycle behavior, especially Google Play edits.

ASO image changes should cover:

- No screenshots.
- Multiple locales.
- Device/image type mapping.
- Existing media preservation rules.
- Batch size and timeout behavior if touched.

Release note changes should cover:

- Empty notes.
- Unsupported locales.
- Partial update failures.
- Explicit version or track selection.
- Default version or track selection.

## Coverage Bias

Prefer too many focused tests over one broad smoke test.

Good tests assert behavior and edge cases. Weak tests only assert that something
does not throw.

## Documentation Updates

Update docs in the same change when you alter:

- Architecture boundaries.
- Store API lifecycle assumptions.
- Validation commands.
- Release or publish behavior.
- Known reliability pitfalls.
