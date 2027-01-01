# 6. Several board folders: one setting, one folder per line

**Date:** 2026-12-31 · **Status:** accepted

## Why

Somebody with two boards that have nothing to do with each other had to make a third folder, a Backlog.md workspace with only a list of `projects`, to see both. The setting `folder` took one folder.

## Decision

The setting `folder` keeps its key and its type and becomes a text of several lines, with one folder on each. A folder is a single project or a workspace, in any mix. All their projects stand in the one list of the header.

- An old value is a list of one line, so nothing has to be converted.
- The page and the worker name a board by its folder and its project together. Names, prefixes and card IDs may be the same in two boards. The worker only takes folders that are in the setting.
- The worker watches every project in the list, not only the open one, so that the counts in the list follow changes too. This widens what [5](0005-no-refresh-button.md) says about watching.
- A folder that fails is named above the board, and the others load.

## Not chosen

- **A list as the type of the setting:** Orca has only text, numbers and yes or no
- **A new setting `folders` beside `folder`:** two places for one thing, and the old value must be moved or explained
- **Commas or semicolons between folders:** a folder's name may hold them, and a long line is hard to read and edit
- **Settings `folder2`, `folder3`:** a fixed number, and empty fields for most people
- **All cards on one board:** the boards have different states, and a card's ID alone no longer says where it belongs

## What it costs

- Each read runs the `backlog` command for every folder, side by side. The slowest one decides when the board shows.
- A folder whose name has a line break can't be used.
