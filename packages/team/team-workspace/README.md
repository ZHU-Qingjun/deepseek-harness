---
description: "Durable Agent Team workspaces: the team assistant, functional members, Agent Flows, and team norms."
kind: "package-reference"
---

# @deepseek-ai/dsh-team-workspace

English | [中文](README.zh.md)

## Summary

`dsh-team-workspace` stores one durable record per Agent Team workspace: the team assistant who coordinates the others, the functional members it delegates to, the reusable Agent Flows that run those members in order, the norms every member follows, and the recorded runs of those flows. The `ctx.teamWorkspaces` service reads and writes those records through the `workspace` Remote, and every write is a compare-and-set on the workspace revision.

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

The workspace holds the team configuration a reader builds in the Agent Team surface. The team assistant is the workspace's single interaction entry and cannot be removed. Functional members carry the role preset they run as, the mentor training them, a model preference, skill allowlist, and write-access switch. A flow lists ordered steps, each naming a member and whether a person confirms before the step runs; a flow's trigger is either manual or a schedule the reader sets. `syncFlowSchedule` registers that schedule with `ctx.schedule` — a task that prompts the team assistant conversation on the cron — and clears it when the trigger becomes manual; the flow stores the schedule id so a later edit clears the same task. A workspace also links to the conversation where its team assistant works: `linkAssistantSession` sets or clears that Session reference, and a workspace stored before the field existed loads without one. An Agent Flow's steps can record the artifact paths they produce: `advanceFlowRun` merges the paths it is given into the step's `artifacts`, the distinct paths a run produced are its deliverables, and a workspace stored before this field existed loads with none. A run records one execution of a flow: every step starts pending, a step with a confirm gate starts waiting for a person, and advancing or canceling a run updates the step statuses and settles the run when no step remains.

Every write names the revision the caller read. A stale revision rejects the write with `TEAM_WORKSPACE_STALE_REVISION`, so two surfaces editing one workspace never overwrite each other silently. Adding a member or flow generates its identity inside the service and returns the committed workspace, so the caller reads the new id from the stored record rather than predicting it.

The service validates each stored record's identity against its key on open; a record whose `id` contradicts its stored key rejects the open with `TEAM_WORKSPACE_RECORD_INVALID` rather than loading as a misread workspace.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The registry opens the `team_workspace` storage domain at `[Service.init]` and keeps one `workspaces` table keyed by workspace id. Every mutation reads the stored record, checks the caller's expected revision, derives the replacement content from that stored record, and commits the next revision on the domain's update chain, so a stale write leaves the stored record and its revision as they were. The generated identities use a seed that checks the record's existing ids, so no write can collide with a member or flow the workspace already holds.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | The `teamWorkspaces` service and its Remote methods |
| [`src/spec.ts`](src/spec.ts) | The stored record schema and the storage domain declaration |
| [`src/types.ts`](src/types.ts) | Public identities, records, and request values |
| [`src/error.ts`](src/error.ts) | Typed failures and their stable codes |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Team packages](../README.md) — the task board, the role presets, and the model-facing tools.
- [Web agent-technique surface](../../client/AGENTS.md) — the Client half that reads this Remote.

-----

<a id="model-experience"></a>
## Model Experience

None, as this package registers no model-facing input and the workspace it stores describes the team whose model-facing tools belong to their own packages.

#### KV Cache effect

No direct effect; this package registers no prompt section and adds no model-visible input.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **No automatic step execution** — a run records each step's status and the person confirms or marks each step; dispatching the step to its member through a subagent is not implemented here.
- **Schedule registration requires a mounted schedule service** — `syncFlowSchedule` registers a schedule task for a flow's `schedule` trigger when `ctx.schedule` is present and clears it when the trigger becomes manual; without that service the flow keeps its stored trigger with no registered task.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
