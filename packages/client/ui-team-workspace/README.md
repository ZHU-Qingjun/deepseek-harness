---
description: "The Agent Team workspace in the dsh web client's sidebar: teams, the team assistant, functional members, Agent Flows, and team norms."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-team-workspace

English | [中文](README.zh.md)

## Summary

Select **Agent Team** in the sidebar to create a team and configure it: the team assistant that coordinates the work, the functional members it delegates to, the reusable Agent Flows that run those members in order, and the norms every member follows. The entry exists while the Host serves the `teamWorkspaces` Remote. The team workspace stores configuration; the shared task board and the teammate conversations stay in their own packages.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The page lists every stored team in its left sidebar and shows the selected team's heading, goal, and four tabs: **Tasks**, **Members**, **Agent Flows**, and **Team norms**. With no team stored, it offers a create form that asks for a team name and goal; creating a team also gives it a team assistant.

The **Members** tab shows the team assistant first, then the functional roster, and offers **Open team assistant conversation**: the first press creates a Session in the first Workspace's directory, links it to the team, and opens its conversation; later presses reopen the linked conversation. A linked team shows its **Assistant conversation** state beside the button. A member card names the member, its badge (team assistant or functional member), its role preset, its summary, and its mentor when one is set. Opening a card shows its profile: name, summary, role preset, mentor, model preference, a comma-separated skill allowlist, and the write-access switch. The team assistant cannot be removed. A save against a revision someone else already moved shows the stale notice with a reload press, and the drawer keeps the edit so the member can be saved again.

The **Agent Flows** tab shows one card per flow: its trigger (run manually, or on the cron expression the reader sets), its description, and its ordered steps, each naming the member and whether a person confirms before the step runs. The card's editor changes the flow's name, description, trigger, and steps, including adding and removing steps; a step added in the editor starts on the first member of the roster, and saving the trigger registers or clears the Host schedule for it.

The **Team norms** tab edits the rules every member of the team follows. Saving the norms compares and sets the workspace revision the page read, like every other write.

The **Tasks** tab lists the team's recorded flow runs, newest first, with each run's status and completed-step count, and explains where the team board lives: turning on agent teamwork in a conversation writes the assistant's split tasks to the shared task board, which the conversation's Session panel shows.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The Host half is an empty `apply`, present only so the package holds a Loader row the client module system serves the browser half for. The browser half registers `TeamWorkspacePage` as the `main` panel keyed `team-workspace` and the launcher that selects it into the sidebar's `sidebar.panellist.fixed` list, while `remote.teamWorkspaces` exists: the sidebar renders that list in its own region after the panel list and its More menu and before the workspace browser, so the launcher is always shown, cannot be unpinned, and never enters the More menu. The page state lives in `TeamWorkspaceController`: one `teamWorkspaces/list` read fills the team list, and the create, update, member, and flow writes fold their returned workspace back into the same state. A write carries the revision the page read, so the Host rejects a stale edit with `TEAM_WORKSPACE_STALE_REVISION` and the page asks for a reload instead of overwriting. Each form owns its draft, and the create form and member drawer keep their text while a save is in flight.

| File | Role |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Dictionaries, the main panel registration, and the sidebar launcher |
| [`src/client/team-workspace-controller.ts`](src/client/team-workspace-controller.ts) | Remote reads and writes, state, and the injected face |
| [`src/client/TeamWorkspacePage.tsx`](src/client/TeamWorkspacePage.tsx) | The page: team list, empty state, and selected-team body |
| [`src/client/TeamWorkspaceBody.tsx`](src/client/TeamWorkspaceBody.tsx) | The heading, the tab row, and the active tab's panel |
| [`src/client/TeamMembersPanel.tsx`](src/client/TeamMembersPanel.tsx) | The roster, add-member form, and member card |
| [`src/client/TeamMemberDock.tsx`](src/client/TeamMemberDock.tsx) | The member profile drawer |
| [`src/client/TeamFlowsPanel.tsx`](src/client/TeamFlowsPanel.tsx) | Flow cards, the step list, and the flow editor |
| [`src/client/TeamNormsPanel.tsx`](src/client/TeamNormsPanel.tsx) | The team norms editor |
| [`src/client/locales.ts`](src/client/locales.ts) | Page copy in eight languages |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Team workspace service](../../team/team-workspace/README.md) — the Host records and Remote this page reads and writes.
- [Team roles panel](../ui-settings-team-roles/README.md) — the built-in role presets a member runs as.
- [Shared tasks board](../ui-agent-team/README.md) — the team board the Tasks tab points to.

-----

<a id="model-experience"></a>
## Model Experience

None, as this browser page registers no model-facing input and the workspace it edits configures the team whose model-facing tools belong to their own packages.

#### KV Cache effect

No direct effect; this page adds no model-visible input.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **No automatic step execution** — the page starts a run and lets you confirm or mark each step; dispatching a step to its member belongs to a later package.
- **No schedule delivery** — a flow's schedule trigger stores the cron the reader set; registering that schedule with the schedule service is not implemented here.
- **Only the assistant has a linked conversation** — the team assistant links to one Session through the workspace record; functional members still run through their Session's Subagent tree rather than a conversation the page creates.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
