---
kind: upgrade-guide
description: "A new `team-roles` package stores durable team roles and derives internal `role-<id>` Agent presets from them, adding a model-visible prompt section and an `internal` preset flag; the task board gains blocked and failed tasks at `team/task` version 3 with a config-gated approval wait."
---

# Team roles derive internal Agent presets

English | [中文](guide.zh.md)

## Change

A new package, `@deepseek-ai/dsh-team-roles`, owns the roles a team assistant delegates to. It registers `ctx.teamRoles`, opens the storage domain `team_roles` (version 1, one `roles` table), and seeds `requirements`, `designer`, `developer`, and `tester` when the domain is empty; an existing record is never replaced by its seed.

Each record compiles into the Agent preset `role-<id>`: the role instructions as its persona prefix, its tools selected by the record's capability switches. Edits and resets compare-and-set on `revision`: a stale request fails with `TEAM_ROLE_STALE_REVISION` and writes nothing, and an Agent keeps the revision it joined.

- The `base` bundle mounts a `team-roles` row after `tool-agent-team`, so each Session reads one fixed `team:roles` prompt section (about 70 words) and the system prompt gains a `TEAM_ROLES` order. `PresetDefinition` and `@deepseek-ai/dsh-agent-preset` accept `internal?: boolean`; a Session preset roster omits an internal preset.
- `team/task` records move to version 3 and the `agentTeam` projection to state version 8. Version 2 records stay readable without annotations, and an earlier checkpoint is rebuilt from the log, not migrated. There is no downgrade path: an older build stops at the unknown record version.
- Task actions gain `block`, `unblock`, `fail`, and `retry`. `block` requires `reason` and accepts `external` (default) or `waiting-input` as `blocked_kind`; `waiting-approval` is written only by the approval wait. `retry` is Lead-only and returns a failed task to pending. Only a completed task satisfies a dependency.
- Task views gain `ownerRole`, `blockedKind`, `blockedReason`, and `failure`; `ownerRole` records the owner's composed Agent preset when observable, never as authorization.
- `autoBlockOnApproval` (default `false`) marks the owner's in-progress task blocked with `waiting-approval` while its `approval/request` or `user-questions/request` is pending, and restores it afterwards. The shipped `web-app` bundle enables it.

Affected: profiles composing presets or rendering the roster, deployments replacing the base bundle patch, and clients reading `agentTeam` views or calling `team_task_update`.

## Migration

1. Run `pnpm install`, start `dsh`, and confirm no missing plugin; a profile on the shipped `base` bundle needs no edit.
2. A profile composing its own plugin list mounts `@deepseek-ai/dsh-team-roles` after its Team rows; the package resolves its own plugin rows.
3. A client reading presets from another source omits any preset declared `internal: true`.
4. No stored Session needs migration: earlier checkpoints refold from the log, and task records written by this release stay as they are.
5. A client switching on task status handles `blocked` and `failed` and treats the four new view fields as optional.
6. Set `autoBlockOnApproval: false` where waits should not be annotated; the shipped `web-app` bundle enables it, so a board shows a waiting task as blocked.
7. `ctx.teamRoles.update`, `reset`, `retryPreset`, and `list` are Remote methods without a shipped UI.
