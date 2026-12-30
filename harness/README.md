# How a change is made

Two kinds of documents lead the code:

- A **SPEC** in [specs/](specs/board.md) says what the plugin does now: scenarios, each with the test that proves it, and its
  limits. It is kept up to date, so it has no history.
- An **ADR** in [adrs/](adrs/README.md) says why it is so: one decision, what else was possible, and what it costs. It is not
  rewritten later. A new ADR replaces it, and the old one then says by which.

The order is SPEC and ADR first, then code, tests and check. Writing down the scenario first shows what is unclear while it is
still cheap to change.

| The change | SPEC | ADR |
|------------|------|-----|
| New or different behavior | Yes | If there was a real choice |
| A new permission, dependency at run time, or way to read or write the board | Yes | Yes |
| A bug: the SPEC was right | Add the scenario if it was missing | No |
| Refactoring, packages, words | No | No |

Start from the [SPEC template](specs/template.md) or the [ADR template](adrs/template.md).

## The check

`bun run check` reads the documents and fails when

- a scenario names no test, or one that doesn't exist in `src/*.test.ts`;
- two scenarios have the same number;
- a link to a file or a heading in this repository leads nowhere.

A scenario that no test can cover says `By hand:` and how to look at it. The check counts those, so that they stay few.
[The workflow](../.github/workflows/check.yml) runs this and the other checks of [AGENTS.md](../AGENTS.md) for each pull request.
