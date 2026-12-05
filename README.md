# Undertone

A discreet, self-hosted web music player. It runs in the browser, installs as a
PWA on your phone, and plays music from one folder on your home-lab server, plus
internet radio. It includes a full web file manager, an iTunes-style library with
metadata and AI-assisted lookup, playlists, history, configurable colour themes,
and a player bar that is always on screen. It is deliberately plain, with no
artwork, so it looks like an ordinary tool on a work computer.

This repository is set up for **spec-driven development**: the specification
comes first, and a coding agent (Claude Code, OpenCode, …) implements it.

## Start building

Open the repository in Claude Code or OpenCode and say:

> Implement Undertone following AGENTS.md.

The agent reads `AGENTS.md`, plans against the spec, asks you for the tech stack
(or uses your template if it is in the repo), writes the plan and tasks, and then
builds the app user story by user story, P1 first.

## What's here

| Path | What it is |
|---|---|
| `AGENTS.md` | Instructions for coding agents (also loaded by `CLAUDE.md`) |
| `.specify/memory/constitution.md` | Governing principles; non-negotiables included |
| `specs/001-personal-music-player/spec.md` | The specification: 10 user stories, requirements, success criteria |
| `specs/001-personal-music-player/ux.md` | UX guide: layout, interactions, shortcuts, theming, player behaviour |
| `specs/001-personal-music-player/checklists/requirements.md` | Spec quality checklist and traceability |
| `design/` | Visual design: 10 screens (desktop and phone) as HTML sources |
| `docs/intent.md` | Product vision, goals, non-goals |
| `docs/decision-log.md` | Every decision made with the client, incl. superseded ones |
| `docs/future-backlog.md` | Deferred ideas |

## Optional: GitHub Spec Kit commands

If you want the `/speckit.*` slash commands, run `specify init --here --ai claude`
(or `--ai opencode`) and keep **this** repository's `constitution.md` when asked to
overwrite. Then use `/speckit.plan`, `/speckit.tasks`, `/speckit.analyze`,
`/speckit.implement`. Without Spec Kit, `AGENTS.md` describes the same workflow.
