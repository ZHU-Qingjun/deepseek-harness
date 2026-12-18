---
description: "Expose the team role catalog, let the root Lead delegate work to a role's derived preset, and give the Lead its fixed dispatch guidance."
kind: "package-reference"
---

# @deepseek-ai/dsh-tool-team-roles

English | [中文](README.zh.md)

## Summary

`dsh-tool-team-roles` connects the durable roles from [`dsh-team-roles`](../team-roles/README.md) to model work. `list_team_roles` shows every role the deployment can run, and `delegate_to_role` starts one fresh teammate under the role's `role-<id>` preset, then binds it to a shared task. Both tools exist only while Team mode is enabled: the catalog reaches every member of the tree, while delegation is the root Lead's alone. The package also ships the fixed `team:lead-policy` prompt section that the `team-lead` preset mounts, so the Lead reads one contract for dispatch order, parallel boundaries, and unresolved task outcomes.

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

Mount the tools once in a composition that already provides `ctx.teamRoles`, `ctx.agentTeams`, `ctx.subagents`, and a local subagent provider; the shipped base bundle mounts this row after `team-roles`. The Lead guidance is a separate row, intended for the `team-lead` preset:

```yaml
- id: team-lead
  name: '@deepseek-ai/dsh-tool-team-roles/lead-policy'
```

The default provider is `spawn`. A deployment starts role agents elsewhere by setting `provider` to another registered provider that supports `agentPreset` and does not inherit the parent conversation.

### `list_team_roles`

Returns one compact JSON object, `{ roles: [...] }`, in catalog order. Each row carries `id`, `name`, `description`, `capabilities` (`filesystem`, `bash`, `web`, `skills`, and `model` when the role declares one), `builtin`, and `order`. The tool is available to every member of an enabled tree and reads the stored records without appending to a Session log.

### `delegate_to_role`

Only the root Lead of an enabled tree sees or may call this tool.

| Field | Meaning |
|---|---|
| `role` | Role id from `list_team_roles` |
| `brief` | Complete task text; a new task's subject is its first line |
| `task_id` | Existing pending or in-progress task to reassign instead of creating one |
| `blocked_by` | Task ids that must complete before a new task may start |
| `write_scopes` | Advisory workspace-relative write prefixes for a new task |
| `model` | Model id for this delegation; accepted only when the role declares a model capability |

Without `task_id`, the call records a pending shared task (subject from the brief's first line, description from the whole brief, plus the submitted blockers and write scopes) and starts the role agent. It then reassigns that task to the child, which moves it to `in_progress`. With `task_id`, it reads the task and reassigns it after the child starts. A task whose blockers are not all `completed` is recorded and starts no agent; call again with its `task_id` once the blockers complete. A start that fails leaves the task unchanged and reports the failure with the task id.

Errors name the outcome and preserve a routable code: `TEAM_ROLE_NOT_FOUND` for an unknown id, `TEAM_ROLE_PRESET_UNAVAILABLE` for a missing or broken preset or an unusable provider, `TEAM_ROLE_MODEL_DENIED` for a model a role does not permit, `TEAM_LEAD_REQUIRED` for a non-root caller, and `ACTIVATION_LIMIT_REACHED` or another subagent failure when the start is rejected. No failed call leaves a started agent without a task: a child whose reassignment fails is stopped before the error returns.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin owns one `AgentToolRegistry`, the same dynamic per-Agent set the Team task tools use. On `agent/created`, `subagent/start`, a `team/mode` event, and `agent/disposed`, it recomputes each live Agent's names: the catalog for every member of an enabled tree, both tools for its root, and nothing while Team mode is off. Calling a tool is still gated on the current mode, so a call that races a mode change fails with `TEAM_DISABLED` instead of touching the board.

Delegation validates before it writes: the role exists, its preset reports no `broken` and `ctx.teamRoles.ready(presetId)` confirms an in-flight remount settled, and the provider supports an independent preset. The model rule is next: a supplied `model` requires the role's `capabilities.model` to exist, and the role's own model applies when the call omits one. Only then is a task created or read. New tasks are checked for readiness from the board, so an unfinished dependency returns `{ started: false, role, taskId }` without an activation. Existing tasks must be `pending` or `in_progress` and ready; a terminal state rejects before any agent starts.

The activation passes `agentPreset: role.presetId`, the role's display name as the label, the brief as the prompt, and the resolved model as `agentOptions.model`. The child inherits no parent conversation. After publication, the task is reassigned to `activation.childId` at the revision that was read; a stale revision, cancellation, or discovery failure stops that exact activation before the error is returned, so a caller never receives a started agent without its task.

The `lead-policy` entry is a second Cordis plugin. It registers one fixed `team:lead-policy` section at the `TEAM_LEAD_POLICY` order, immediately after the Team policy and before the role catalog section. The text covers the dispatch order, parallel boundaries, the rule that no required task may be unfinished at the final answer, the handling of `failed` and `blocked` tasks, and the waiting-input loop that runs through the Lead.

| Source | Role |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Tool registration, per-Agent gating, delegation transaction |
| [`src/lead-policy.ts`](src/lead-policy.ts) | Fixed Lead guidance and its prompt section |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Agent Teams subsystem](../../../docs/subsystems/agent-team.md#roles) — role records, preset derivation, and task transitions.
- [Team roles](../team-roles/README.md) — the durable records and their derived presets.
- [Team group](../README.md) — the packages a team composition mounts.

-----

<a id="model-experience"></a>
## Model Experience

### Role catalog and delegation tools

#### What the model sees

The catalog tool description states what a role row carries. The delegation description states the root-only rule, the single-level limit, that a role agent cannot start agents, that a role agent cannot call `ask_user_question`, how a task is created or reassigned, and what a blocked or failed start leaves behind. Calling either tool returns the catalog rows or the delegation outcome; a rejected call returns its coded error text.

#### Token effect

The catalog result is one JSON line per role, bounded by the deployment's role count. Both tool schemas are present in every request of an enabled tree, and the delegation result names the role, task, and child.

#### KV Cache effect

The catalog and both tool schemas sit in the reusable request prefix while Team mode is on. Toggling the mode changes that prefix; starting a role agent composes a new prefix from that role's revision.

### Lead guidance section

#### What the model sees

The `team-lead` preset adds about 200 words of fixed guidance: read the catalog, dispatch requirements, designer, developer, and tester; run independent work in parallel; do not answer while a required task is unfinished; retry, reassign, or explain a failed task; resolve a blocked task with the user; and relay a waiting-input question through the Lead.

#### Token effect

The section is identical in every `team-lead` Session of the deployment.

#### KV Cache effect

The section is stable for the preset and sits in the reusable request prefix. Editing a role does not change it.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **One level only** — a role agent starts under its role preset, which does not include this tool, so it cannot delegate again. A Lead that needs a second-level specialist must do that work in its own tree.
- **The Lead chooses every delegation** — there is no task field naming a required role and no automatic dispatch; the Lead reads the board and decides.
- **Readiness is a start gate** — a new task with unfinished blockers is recorded but no agent starts; the Lead must call again with `task_id` after the blockers complete.
- **A model is a role capability** — a delegation cannot choose a model for a role that declares none, because the role record is the source of that capability.
- **No role UI** — this package adds no page, filter, or role badge; a Host caller uses `ctx.teamRoles` directly.
- **Reassignment is the only binding** — the tool never claims a task on behalf of the child; the Lead's reassign records the owner, so a role agent must not be expected to hold a claim it never made.

### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The tool package depends on `dsh-team-roles` for the record type and error class, and on `dsh-subagent` for the activation contract. It does not import the Agent loop. The prompt order name `TEAM_LEAD_POLICY` lives in `dsh-system-prompt`, so a deployment that does not mount this package still has one ordering map.

</details>
