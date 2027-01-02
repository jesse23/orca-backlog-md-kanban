# 3. The side panel first, the tab second

**Date:** 2026-12-30 · **Status:** replaced by [7](0007-full-page-instead-of-the-tab.md)

## Why

A board is looked at for a moment, many times a day, beside a terminal or an editor. As a tab it takes the place of the work.

## Decision

The board opens in Orca's side panel. The command **Backlog.md Kanban: Open** shows the same page in a tab, for more room. Orca opens a tab only for a file, so the command makes an empty one, in a folder that Git ignores.

## Not chosen

- **Only a tab:** needs a file in the workspace, and hides what one works on
- **Only the panel:** five columns don't fit next to each other
- **A button for the tab in the panel:** tried and removed: it took a second row in a narrow panel, for something the command palette does

## What it costs

- Everything must work at about 320 px: one row at the top, and columns that scroll sideways while dragging.
- The empty file has to be explained in the README.
