# Design Docs

This index catalogs durable design decisions for the repository.

## 2026-06-02: Agent-First Docs Spine

Status: APPROVED

Summary:

Add a short `AGENTS.md` and a structured docs spine so coding agents can quickly
understand architecture, workflows, quality expectations, reliability pitfalls,
and planning conventions.

Chosen approach:

- `AGENTS.md` is a table of contents, not a long manual.
- Durable repository knowledge lives in `docs/`.
- First pass adds documentation and validation guidance, not custom linters.
- Known reliability pitfalls are captured before future agents rediscover them.

Related files:

- `AGENTS.md`
- `docs/README.md`
- `docs/AGENT_GUIDE.md`
- `docs/ARCHITECTURE.md`
- `docs/QUALITY.md`
- `docs/RELIABILITY.md`
- `docs/PLANS.md`
- `docs/exec-plans/tech-debt-tracker.md`

Source:

- OpenAI, "Harness engineering: leveraging Codex in an agent-first world"
  https://openai.com/index/harness-engineering/
