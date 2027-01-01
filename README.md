# Backlog.md Kanban

See and move your [Backlog.md](https://github.com/MrLesk/Backlog.md) tasks in [Orca](https://www.onorca.dev)'s side panel, or in a tab. It is Backlog.md's own kanban board, without a server or a port: the plugin runs the `backlog` command for you.

> **Unofficial.** This plugin is not made, reviewed or supported by the Backlog.md project. Please report its problems [here](https://github.com/jesse23/orca-backlog-md-kanban/issues), not there.

<p>
  <picture><source media="(prefers-color-scheme: light)" srcset="images/panel-light.png"><img src="images/panel-dark.png" width="49%" alt="The board in the side panel: columns with cards, and the progress at the top"></picture>
  <picture><source media="(prefers-color-scheme: light)" srcset="images/filter-light.png"><img src="images/filter-dark.png" width="49%" alt="The filter: a search field, labels and priorities with their counts"></picture>
</p>

## What it does

- **Shows the board** of one project, or of several with a list to pick from: from as many folders as you like, each a single project or a Backlog.md workspace.
- **Moves cards:** drag one to another column or place. Select several with Cmd (Ctrl) or Shift and drag them together. In a narrow panel the columns scroll while you drag near the edge.
- **Opens a card** with its description, plan, acceptance criteria, subtasks, notes and comments, to read.
- **Filters** by text, label and priority. Click a label on a card to filter by it. Dragging still works, and hidden cards keep their order.
- **Follows changes** made by the command line, an agent or an editor. There is no refresh button, because it needs none.
- **Wears Orca's theme.** Each state has a color by its place in the workflow: none for the first, green for the last. The progress bar at the top shows the share of each. Priorities are a soft red, yellow and blue, from high to low.

<picture><source media="(prefers-color-scheme: light)" srcset="images/tab-light.png"><img src="images/tab-dark.png" alt="The whole board in a tab"></picture>

<picture><source media="(prefers-color-scheme: light)" srcset="images/card-light.png"><img src="images/card-dark.png" alt="An opened card beside the board"></picture>

## What it needs

- **Orca** 1.4.291 or newer.
- **Backlog.md** 2.1 or newer, on the same machine: `npm install -g backlog.md`, then `backlog --version`. Older versions answer in another format, and the board then says so.

## Install

```sh
orca plugin install jesse23/orca-backlog-md-kanban
```

Orca shows what the plugin may do and asks before it runs it.

1. Open **Backlog.md** in the right sidebar.
2. Type the folder of your project, the one that holds `backlog`, or of a Backlog.md workspace. A full path, or one that starts with `~/`.
3. For more room, run **Backlog.md Kanban: Open** from the command palette. This opens the same board in a tab.

### Several boards

The folder button at the top of the board opens the list of your board folders. Type another folder there, such as `~/bakery`, and press **+** to add it; **×** takes one off the list and leaves its files alone. The name at the top then opens a list of all their projects.

Each card stays in the folder it came from, also when two boards have the same name or the same card IDs. If a folder is missing or broken, the board names it and shows the others. The folder you chose in an older version is on the list already.

If the board says that it can't find `backlog`, make sure that the command works in a new terminal, then press **Retry**.

## What it may do, and why

A plugin with a worker runs as you: Orca doesn't lock it into a sandbox, so it could do what you can do. This is what it does with that, and you can read it in `src/`.

| Orca asks for | Used for |
|---------------|----------|
| Its own settings | To remember the list of board folders |
| Read your workspaces | To find the workspace that you open the tab from |
| Open files in your workspaces | To open the tab |

Orca's own wording for the last two is wider, as it names all that such a permission allows.

Besides that, it starts the `backlog` command in your board folders, to list and open tasks and to change the state and order of those you drag, and it watches those folders for changes. It makes no network requests, starts no agents, uses no terminals and collects nothing.

Orca opens a tab only for a file. So the command makes an empty one, `.backlog-md-kanban/Backlog.md Kanban`, in the workspace you run it from, with a `.gitignore` that keeps it out of Git. You can delete that folder at any time. The side panel needs no file.

## Limits

- Tasks can't be created or edited here, only moved. Use the `backlog` command, or your agent.
- No milestones, documents, decisions or statistics.
- Cards don't show how many comments a task has, and Mermaid diagrams show as their source.
- The board needs its folders on the machine Orca's plugins run on.
- Used on macOS. On Linux only its tests have run, and on Windows nothing has been tried.

## Credits

- [Backlog.md](https://github.com/MrLesk/Backlog.md) by its authors, MIT: the board, its cards and the task view are its own web interface, version 2.1.1, with small changes.
- [Todo Kanso](https://github.com/0xskars/todo-kanso), MIT: the idea of how states are colored.
- All licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The plugin itself is [MIT](LICENSE).

## Development

[AGENTS.md](AGENTS.md) says how to work here and [harness/](harness/README.md) what the plugin does and why, for people and agents alike.

Orca loads `src/` as it is and the board from `board/`, which is built from `web/` and `vendor/backlog` and committed.

| Command | What it does |
|---------|--------------|
| `bun install --ignore-scripts` | Installs what the build needs |
| `bun run build` | Builds `board/` and `THIRD_PARTY_NOTICES.md` |
| `bun run vendor <checkout>` | Copies the used files of a Backlog.md checkout to `vendor/backlog` |
| `orca plugin test .` | Tests the worker against the real `backlog` command, in temporary folders |
| `orca plugin dev load .` | Loads this folder into your Orca |

`web/orca-theme.css` gives Backlog.md's color and font variables the ones Orca hands the frame. `web/swaps` holds what replaces parts of Backlog.md: its HTTP client, contexts, and what a read-only task does not need.
