# 7. A full page beside the side panel, and no tab

**Date:** 2027-01-02 · **Status:** accepted

## Why

Five columns need more room than a side panel has. Until now that was a tab, and Orca opens a tab only for a file, so a command made an empty one in the workspace. Since 1.4.330 Orca gives a plugin a page over the whole window, with an icon in its navigation and a place in Back and Forward. It needs no file.

## Decision

The same board is a side panel and a full page, both always on. The tab is gone, with its command, its file, and the permissions to read workspaces and open files in them. Who wants only one of the two hides the other icon in Orca itself.

Both share the list of board folders. Each remembers its own project, filter, open card and scroll position, in the storage of the plugin's pages and not in the settings. It is saved on every change, as Orca closes the page without notice.

## Not chosen

- **Only the page:** a board is looked at many times a day, beside a terminal or an editor, and a page takes their place
- **Only the panel:** no room for five columns, which is why there was a tab
- **A setting for which one shows:** Orca can already hide each icon, and two places for one thing confuse
- **Keep the tab too:** a third way to the same board, and the only one that needs a file and two permissions
- **One view for both:** the page may show another project or filter than the panel, and a narrow panel's scroll position means nothing on a page

## What it costs

- It needs Orca 1.4.330. An older one refuses this version.
- Nothing opens the page from the command palette any more.
- An empty `.backlog-md-kanban` folder of the tab stays in the workspaces where somebody used it. The plugin can no longer delete it; the README says that it can go.
- The page starts from nothing each time it is opened, so it asks for its own project right away.
