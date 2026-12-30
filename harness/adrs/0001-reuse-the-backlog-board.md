# 1. Reuse Backlog.md's own board

**Date:** 2026-12-30 · **Status:** accepted

## Why

People who use Backlog.md know its web board. A second board that looks and sorts a little differently would confuse them, and would have to follow each change of Backlog.md by hand.

## Decision

The files of Backlog.md's web interface that the board needs are copied from a released version into `vendor/backlog`. A few small patches in `scripts/vendor.ts` and replacements in `web/swaps` fit it to Orca. The copy stops when a patch no longer fits.

## Not chosen

- **A board of our own:** smaller, but we would write drag and drop, selection and the task view again, and drift away from the original
- **A fork of the whole project:** most of it is a command line and a server that we don't need
- **Backlog.md as a package:** it publishes the command, not its interface

## What it costs

- The built page is about 2 MB, as it holds the Markdown view and its languages.
- A new version of Backlog.md means copying again and looking at the board.
- The licenses of all packages in the bundle go with it: `THIRD_PARTY_NOTICES.md`.
