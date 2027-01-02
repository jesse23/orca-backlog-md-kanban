# Working on Backlog.md Kanban

An Orca plugin that shows a Backlog.md board. [README.md](README.md) says what it does for its users,
[harness/README.md](harness/README.md) how a change is made.

## Order of work

1. Behavior changes? Update the [SPEC](harness/specs/board.md) first.
2. A choice that is hard to undo, or that somebody would ask "why?" about? Add an [ADR](harness/adrs/README.md).
3. Then the code, with a test for each new scenario.
4. Then the checks below. Say in the pull request what you did not check.

A typo, a refactoring or an update of a package needs neither a SPEC change nor an ADR.

## Where things are

| Path | What it is |
|------|------------|
| `src/` | The worker, which Orca loads as it is: runs `backlog`, watches the files, answers the board |
| `web/` | The board's page: header, filter, colors, and `swaps/` for the parts of Backlog.md it replaces |
| `vendor/backlog/` | Files of Backlog.md. Never edit them by hand: patches are in `scripts/vendor.ts` |
| `board/`, `THIRD_PARTY_NOTICES.md` | Built and committed. Never edit them by hand: `bun run build` |

## Checks

| Command | What it checks |
|---------|----------------|
| `bun run check` | Every scenario of a SPEC names a test that exists, and no link between the documents is broken |
| `bun run types` | The types of `src/` and `web/`. First run `orca plugin types .` once |
| `bun run build && git status --short` | The committed `board/` is up to date |
| `orca plugin validate .` and `orca plugin check .` | What Orca wants from a plugin |
| `orca plugin test .` | The worker against the real `backlog` command |

On Linux the command of Orca is `orca-ide`. A change of looks is also checked by eye, in a dark and a light theme, at the
width of a side panel (320 to 420 px) and on the full page.

## Rules

- No new permission, network request or server without an ADR.
- A card may show in its new place only when the file says so.
- Try things out on a board made for it, never on somebody's real one.
- This repository is public: no names, paths, addresses or tasks from anybody's work, also not in pictures, tests and commits.
