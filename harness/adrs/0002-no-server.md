# 2. No server: run the backlog command

**Date:** 2026-12-30 · **Status:** accepted

## Why

Backlog.md's web board talks to a server on a local port. In Orca that would mean one more process for each project, a port that may be taken, and a page that must reach the network.

## Decision

The page asks the plugin's worker, and the worker runs the `backlog` command. Tasks are read with its JSON output and changed with `backlog task edit`. The worker never writes a task file itself. After a move it reads the files again and compares.

## Not chosen

- **Start `backlog browser` and show it:** a port, a process to look after, and network access for the plugin
- **Read and write the task files ourselves:** fast, but the rules for these files belong to Backlog.md, and a mistake damages somebody's tasks

## What it costs

- The user installs Backlog.md 2.1 or newer; older versions have another JSON format.
- Each move is one or more runs of the command, about a tenth of a second each.
- What the command does not say, the board can't show, such as the number of comments.
