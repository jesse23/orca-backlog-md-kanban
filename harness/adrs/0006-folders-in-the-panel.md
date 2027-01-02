# 6. Several board folders, added and removed in the panel

**Date:** 2026-12-31 · **Status:** accepted

## Why

Somebody with two boards that have nothing to do with each other had to make a third folder, a Backlog.md workspace with only a list of `projects`, to see both. The plugin took one folder, in a field of Orca's Settings.

## Decision

The plugin takes a list of folders, each a single project or a workspace. They are added and removed where the board is: a button in its header opens the list and a field for one more. There is no field in Orca's Settings any more.

- The list is still kept with the plugin's settings, under the key `folder`, without declaring it in the manifest. Orca hands a plugin all that is stored for it and checks only what is declared. So the one folder that an older version saved is read as a list of one, nothing has to be converted, and no new permission is needed.
- The page and the worker name a board by its folder and its project together. Names, prefixes and card IDs may be the same in two boards. The worker only takes folders that are on the list.
- A folder counts when it holds a board itself. The `backlog` command also looks in the folders above, so a folder that lost its board would otherwise show another one. Only the one folder of an older version may be inside a board, as that worked before; the board's own folder takes its place when a second one is added.
- The worker watches every listed project, not only the open one, so that the counts in the list follow changes too. This widens what [5](0005-no-refresh-button.md) says about watching.
- A folder, or a project of a workspace, that fails is named above the board, and the others load.

## Not chosen

- **A text in Orca's Settings with one folder per line:** built first. It is far from the board, says nothing about a wrong path, and its form has to be explained. Orca's settings have no lists
- **`storage:own` for the list:** the better name for it, but a new permission that everybody has to approve, and the old value would have to be moved
- **Both the panel and Settings:** two places for one thing
- **All cards on one board:** the boards have different states, and a card's ID alone no longer says where it belongs

## What it costs

- Orca's Settings no longer show which folders are used.
- It rests on Orca keeping settings that are not declared. Its versions 1.4.291 to 1.4.330 do.
- Each read runs the `backlog` command for every folder, side by side. The slowest one decides when the board shows.
