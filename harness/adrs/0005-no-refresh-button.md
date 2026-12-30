# 5. No refresh button

**Date:** 2026-12-30 · **Status:** accepted

## Why

Agents and the command line change tasks while the board is open. A board that may be old needs a button, and a button makes one wonder whether the board is old.

## Decision

The worker watches the folder of the open project and tells the page, which reads again. The page also reads when it is shown again and once a minute, in case a change was missed.

## Not chosen

- **A refresh button:** it would hide a bug in following changes instead of showing it
- **Only reading every few seconds:** runs the command all day for nothing, and is still late

## What it costs

- Following changes must really work, so it is a scenario of the SPEC, also for a hidden panel.
- A folder nobody has asked about for two and a half minutes is no longer watched; showing the panel starts it again.
