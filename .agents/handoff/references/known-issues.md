<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Known Issues

This is the project's architectural reality check. It documents problems caused by hard capability limits in the current foundational technology when a real fix requires replacing or re-architecting that foundation.

> **Agent rule:** Nothing in this file is accepted as a permanent flaw or excused as "won't fix." Treat every current item as unresolved. Do not disguise the problem with a local patch that cannot satisfy the requirement; state the technological limit honestly and outline the foundational change that can resolve it.

## File Boundary

- Foundational technology means the core database, auth provider, framework or runtime, infrastructure platform, protocol, or fundamental algorithmic approach on which the project is built.
- Add a problem here only when evidence shows the current foundation cannot support a correct solution.
- Cost, difficulty, priority, or lack of developer time are not foundational limitations. If the current stack can solve the problem, it belongs in bugs.md.
- Every entry must explain the blocked requirement, why the current foundation cannot meet it, and what replacement or architectural change would make a real fix possible.
- An interim mitigation may reduce harm, but it is not a fix and must not hide the unresolved limitation.
- When a migration becomes active, link its decision, roadmap, and tasks here. Keep the issue until the foundational change is complete and the original requirement is verified.

## Current Foundational Issues

These are unresolved problems that require a change to the project's foundation.

<!--
Current foundational issue entry:

### FOUNDATION-001 — Short title
- Status: demonstrated | evaluating alternatives | migration planned | migration in progress
- Current foundation:
- Blocked requirement:
- Observed limitation:
- Why the current foundation cannot solve it:
- Evidence:
- Required foundational change:
- Candidate replacement or approach:
- Migration impact:
- Interim mitigation: none
- Next strategic action:
- References: decision, roadmap item, task, research, or upstream documentation
-->

## Resolved Foundational Issues

Move an issue here only after the foundational change is complete and the previously blocked requirement has been verified.

<!--
Resolved foundational issue entry:

### FOUNDATION-001 — Short title
- Resolved: YYYY-MM-DD
- Previous foundation:
- Replacement or architectural change:
- Resolution:
- Verification:
- Reference: commit, PR, decision, or migration record
-->
