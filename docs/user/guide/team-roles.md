# Manage team roles and task status

English | [中文](team-roles.zh.md)

## Summary

A Team Lead dispatches members to four team roles: requirements, designer, developer, and tester. The **Team roles** entry in the sidebar opens the panel that edits what each role tells its agents and what those agents may do. The entry sits below the navigation rows and their More button and above the Workspaces section, and it shows while the Host serves the team-role service. Edits apply to new Sessions and new dispatches only; a member already running keeps the definition it started with. The shared-tasks section of a Session panel filters its rows by status and names each owner by role.

## Table of Contents

- [Edit a team role](#edit-role)
- [Restore, repair, and reload a role](#restore-repair)
- [Filter the shared tasks](#filter-tasks)
- [Read a task's status](#task-status)
- [Further Exploration](#further-exploration)

<a id="edit-role"></a>
## Edit a team role

Select **Team roles** in the sidebar, then select **Edit** on a card. The form holds the role's name, description, and instructions, its file access (none, read-only, or read and write), and switches for shell commands, web access, and skills, plus an optional model; an empty model uses the Session's model. **Save** submits the edit at the revision the page read.

Saving an edit that newly grants a dangerous capability — read and write on files, shell commands, or web access — opens a confirmation that lists those capabilities and requires acknowledging them before **Save anyway** becomes available. An edit that removes a capability, or one that only changes text, saves without that confirmation.

When the record changed elsewhere after the page read it, the card states that and offers **Reload**; **Edit** stays unavailable until the page reads the roles again, so an older form cannot overwrite a newer definition. A failed write keeps the form open with the Host's message on the card.

<a id="restore-repair"></a>
## Restore, repair, and reload a role

**Restore defaults** appears on a built-in role and discards its edits behind a confirmation that names the role. Members already running keep the definition they started with.

A role whose derived preset cannot compose an agent carries a **Preset unavailable** tag and the reason on its card; dispatching to it fails until the mount succeeds. **Retry mount** mounts the preset again without changing the record.

<a id="filter-tasks"></a>
## Filter the shared tasks

The **Shared tasks** section of a Session panel shows the tasks of the open Session's Team. Its title row carries a status filter: **All**, **Pending**, **In progress**, **Completed**, **Failed**, or **Blocked**. The choice belongs to the Session and survives closing and reopening the panel; it disappears when the Session is gone. The page badge, the listed rows, and the automatic folding count only the listed rows, so a filter that narrows a long board also stops it folding. A filter that excludes every task keeps the section and states that nothing matches, so the filter stays reachable.

<a id="task-status"></a>
## Read a task's status

Each row states its status. Pending and blocked tasks both show the waiting marker; a blocked row names how it waits — an external dependency, an approval, or a user answer — and its details repeat the reason the Lead recorded. A failed row shows the failure marker and the failure the member reported; the Lead retries a failed task, which returns it to pending without an owner. A completed task shows the done marker, and only a completed task satisfies another task's dependency.

A task row and its details name the owner by the role the member ran, falling back to the agent name and then to its Session id. The same role chip appears on a member row in the Subagents catalog, so a dispatched member reads as its role there too.

<a id="further-exploration"></a>
## Further Exploration

- [Agent team](../../subsystems/agent-team.md) — the Team modes, the task board, and the delegation tools.
- [Subagents](../../subsystems/subagent.md) — the catalog that lists a Session's members.
