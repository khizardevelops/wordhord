# .agents/handoff

This folder is the project brain for AI agents working in this repository.

## Fixed Layout — Do Not Rename, Move Or Delete

Every folder and file name in here is fixed. agent-sesh, the root pointer
files and every later session find the brain by these exact paths.

- Never rename, move or delete memory/, rules/, references/, archive/
  or old_agent_files/, or any file inside them.
- Never delete a file to clean up or start fresh, and never replace one with a
  differently named copy. Edit the content instead; empty sections are fine.
- If a file looks obsolete, rewrite its content and note why in
  memory/last-session.md.

## Required Agent Workflow

1. Read this file first.
2. Read every other file in this folder before changing code.
3. Keep the relevant files updated as work progresses.
4. Before ending a session, update memory/state.md, memory/tasks.md,
   and memory/last-session.md.
5. Do not read archive/ by default. Open a specific snapshot only when
   the task needs historical context.

## Layout

- memory/: mutable session state. Expect to rewrite these as work moves.
- rules/: standing guardrails. Obey these; change them rarely and deliberately.
- references/: project background and tracked problems. Consult as needed.

## Files

### memory/ — session state

- memory/state.md: current implementation status and system shape.
- memory/pipeline.md: how work and data flow through the system end to end.
- memory/tasks.md: next actionable tasks.
- memory/last-session.md: handoff notes from the most recent session.
- memory/decisions.md: settled technical decisions and tradeoffs.

### rules/ — standing guardrails

- rules/style.md: coding and writing style preferences.
- rules/constraints.md: hard rules and limits.

### references/ — background and tracked problems

- references/overview.md: project intent, goals, and non-goals.
- references/glossary.md: project-specific terms.
- references/roadmap.md: near-future direction.
- references/assumptions.md: what is being taken as true, and what still needs verification.
- references/bugs.md: active defects that can be fixed within the current foundational technology.
- references/known-issues.md: foundational technology limits that require replacement or architectural change to resolve.
- references/commands.md: project-specific command reference.

### Not part of default context

- archive/: historical project-brain snapshots.
- old_agent_files/: backups of previous root pointer files.

## Planning Backlog

If the project has `docs/planning/`, that folder is its durable backlog: open
ideas in ideas.md, unpatched bugs in bugs.md, and finished items in its
archive/. Read docs/planning/README.md, ideas.md and bugs.md before
proposing or starting work. Session state stays in this folder; the backlog
stays there.

## Outside This Folder

`.agents/` is a shared folder. `.agents/skills/` holds skills installed
with `npx skills` (skills.sh): on-demand instructions you load yourself when a task
matches one. They are not session state. Anything else sitting beside
`handoff/` belongs to you or to other tools. agent-sesh never creates,
moves, or archives any of it.
