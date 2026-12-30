# Backlog board

[Backlog.md](https://github.com/MrLesk/Backlog.md)'s own kanban board in an Orca tab. There is no server and no port: the tab asks the plugin's worker, and the worker runs the `backlog` command (2.1 or newer).

- Open it with **Open board** in the Backlog board panel of the right sidebar, or with **Backlog board: Open** in the command palette.
- Set **Board folder** in Settings, under Plugins, or in the tab itself the first time: a Backlog.md workspace or a single project. A workspace with several projects has a list to pick one from.
- Drag a card to another column or place. Select several with Cmd or Shift and drag them together. Click a card to read it.
- Changes made by the command line or an agent appear by themselves.

Orca opens a tab only for a file, so the board hangs on `.backlog-board/Backlog board` in the workspace you open it from. The file is empty, a `.gitignore` beside it keeps the folder out of Git, and you can delete it.

Not in this version: creating and editing tasks, milestones, documents, decisions and statistics. Cards do not show how many comments a task has, because the command's list does not say, and Mermaid diagrams show as their source.

## Development

Orca loads `src/` as it is and the tab from `board/`, which is built and committed.

| Command | What it does |
|---------|--------------|
| `bun install --ignore-scripts` | Installs what the build needs |
| `bun run build` | Builds `board/` and `THIRD_PARTY_NOTICES.md` from `web/` and `vendor/backlog` |
| `bun run vendor <checkout>` | Copies the used files of a Backlog.md checkout to `vendor/backlog` |
| `orca plugin test .` | Tests the worker against the real `backlog` command, in temporary folders |

`web/swaps` holds what replaces parts of Backlog.md: its HTTP client, access, theme and workspace contexts, and what a read-only task does not need.
