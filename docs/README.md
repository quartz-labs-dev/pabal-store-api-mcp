# Repository Docs

This directory contains two kinds of documentation:

- Agent-facing repository knowledge, used by coding agents and maintainers.
- User-facing product documentation, published in English and Korean.

## Agent-Facing Docs

- `AGENT_GUIDE.md`: common maintenance workflows.
- `ARCHITECTURE.md`: source layout, dependency direction, and data flow.
- `QUALITY.md`: validation commands, test expectations, and quality rules.
- `RELIABILITY.md`: known pitfalls and production-sensitive invariants.
- `PLANS.md`: planning conventions for risky or multi-file work.
- `design-docs/index.md`: durable design decision catalog.
- `exec-plans/`: active and completed execution plans.

## User-Facing Docs

- `en-US/`: English user documentation.
- `ko-KR/`: Korean user documentation.

Keep these audiences separate. User docs explain how to use the MCP server.
Agent-facing docs explain how to safely change and maintain it.
