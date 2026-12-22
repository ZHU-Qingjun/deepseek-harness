---
kind: upgrade-guide
description: "A new `team-roles` package stores durable team roles and derives internal `role-<id>` Agent presets; tasks gain blocked and failed states at `team/task` version 3; `tool-team-roles` adds Lead-only role delegation and `team-lead`; `tool-ask-user` adds a root-only rule."
---

# Team roles derive internal Agent presets

English | [中文](guide.zh.md)

## Change

- `@deepseek-ai/dsh-team-roles` stores four built-in roles (`requirements`, `designer`, `developer`, `tester`) with instructions, capability switches, and an optional model. Each record compiles into the internal Agent preset `role-<id>`; a Session preset roster omits internal presets.
- `team/task` records move to version 3 and the `agentTeam` projection to state version 8. Version 2 records stay readable; earlier checkpoints rebuild; no downgrade path.
- Task actions gain `block`, `unblock`, `fail`, and `retry`. `block` requires `reason` (`external` or `waiting-input`; `waiting-approval` is written only by the approval wait). `retry` is Lead-only and returns a failed task to pending, clearing its owner. Only a completed task satisfies a dependency.
- Task views gain `ownerRole`, `blockedKind`, `blockedReason`, and `failure`; `ownerRole` is display data, never authorization. `autoBlockOnApproval` (default `false`, enabled by the `web-app` bundle) marks an in-progress task `waiting-approval` during approval or question waits.
- `@deepseek-ai/dsh-tool-team-roles` adds `list_team_roles` for every member of an enabled Team tree and `delegate_to_role` for the root Lead only. Delegation starts one fresh teammate under `role-<id>` and creates or reassigns its task. `base` mounts this row after `team-roles`.
- The `web-app` bundle ships a sixth preset, `team-lead`: the standard tools, a Lead persona, and the fixed `team:lead-policy` section at the new `TEAM_LEAD_POLICY` order, copied into `sdk-preset`.
- `@deepseek-ai/dsh-tool-ask-user` adds `rootOnly`, default `true`. A caller with subagent origin fails before any question and is told to relay through its Lead. `rootOnly: false` passes the call through; `ctx.userQuestions` still rejects a live child with `DELEGATED_CALLER`.
- `delegate_to_role` accepts `model` only when the role declares `capabilities.model`, and passes it as `agentOptions.model`.
- `@deepseek-ai/dsh-client-ui-settings-team-roles` adds a fixed **Team roles** launcher in the new `sidebar.panellist.fixed` region after the panel list. Edits reach new Sessions and dispatches only; shared tasks gain a per-Session status filter and role-named owners, and a failed task reads failed.

Affected: profiles composing presets or roles, clients rendering the roster or task views, and deployments relying on subagents calling `ask_user_question`.

## Migration

1. Run `pnpm install`; a profile on the shipped `base` bundle needs no edit.
2. A custom profile mounts `@deepseek-ai/dsh-team-roles` after its Team rows; add `@deepseek-ai/dsh-tool-team-roles` and a local `spawn` provider for role delegation.
3. A client reading presets elsewhere omits `internal: true` presets, handles `blocked` and `failed`, and treats the four view fields as optional.
4. No stored Session needs migration: earlier checkpoints refold.
5. Set `autoBlockOnApproval: false` where waits should not be annotated.
6. Set `rootOnly: false` to restore the previous pass-through behavior for `ask_user_question`.
7. The shipped `web-app` bundle mounts the Team roles launcher; a custom client bundle adds `@deepseek-ai/dsh-client-ui-settings-team-roles` to register the `sidebar.panellist.fixed` entry and `team-roles` panel. A sidebar replacement must also render `sidebar.panellist.fixed`, or the entry disappears. `ctx.teamRoles` stays Remote-only.
