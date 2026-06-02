# Plans

Plans are first-class repository artifacts when the work is risky, multi-file,
or easy to forget.

## When to Create an Exec Plan

Create a plan in `docs/exec-plans/active/` when work includes any of these:

- Store API lifecycle changes.
- ASO image upload behavior changes.
- Release or publish behavior changes.
- New MCP tool spanning tool, service, and store client layers.
- More than one domain under `src/tools/`, `src/core/`, or `src/packages/`.
- Known reliability pitfall from `docs/RELIABILITY.md`.

Small docs-only changes and narrow tests can use an inline plan instead.

## Plan Shape

Use this structure:

```markdown
# Plan: <title>

Status: ACTIVE
Date: <YYYY-MM-DD>

## Goal

## Not In Scope

## Existing Code To Reuse

## Data Flow

## Implementation Steps

## Tests

## Failure Modes

## Validation

## Decision Log
```

## Active and Completed Plans

- Active plans live in `docs/exec-plans/active/`.
- Completed plans move to `docs/exec-plans/completed/`.
- Do not leave stale active plans after implementation lands.

## Technical Debt

Use `docs/exec-plans/tech-debt-tracker.md` for deferred work that should not be
lost.

A useful debt item includes:

- What is wrong.
- Why it matters.
- Where to start.
- What would prove it is fixed.

Vague TODOs rot. Specific TODOs compound.
