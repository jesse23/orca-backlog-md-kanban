# 4. Orca's theme only, and state colors by place

**Date:** 2026-12-30 · **Status:** accepted

## Why

Backlog.md has a look of its own, light and dark. Beside Orca's themes it looked like a foreign page. An earlier version had a button to switch between both.

## Decision

The board always wears Orca's theme. `web/orca-theme.css` is the one place where the colors come from. States have a color by their place in the workflow, not by their name: none for the first, green for the last, and others between. Only the state's icon and its piece of the progress bar are colored. The bars of a priority are a soft red, yellow or blue. Medium is lighter than high too, as the bars are small; that matters more than the distance of medium to the amber of a state, whose icon has another shape.

## Not chosen

- **Keep the button:** a choice that nobody needs once the board looks right
- **Colors by name:** boards name their states as they like, in any language
- **Colored labels:** a color that one has to learn, and more of them than eyes can tell apart; a click on a label filters by it instead

## What it costs

- Themes differ a lot, so text and marks get a lightness that can be read on every one of them.
- On a board with many states some colors repeat.
