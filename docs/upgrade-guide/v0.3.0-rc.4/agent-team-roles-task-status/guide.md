---
kind: upgrade-guide
description: "A new `team-roles` package stores durable team roles and derives internal `role-<id>` Agent presets from them, adding a model-visible prompt section and an `internal` preset flag."
---

# Team roles derive internal Agent presets

English | [中文](guide.zh.md)

## Change

A new package, `@deepseek-ai/dsh-team-roles`, owns the roles a team assistant delegates to. It registers the Cordis service `ctx.teamRoles`, opens the storage domain `team_roles` (version 1, one `roles` table), and seeds four built-in roles — `requirements`, `designer`, `developer`, `tester` — the first time the domain is empty. An existing role record is never replaced by its seed.

Each record compiles into the Agent preset `role-<id>`. That preset carries the role's instructions as its persona prefix and selects its filesystem, shell, web, and skill tools from the record's capability switches. Edits and resets are compare-and-set on `revision`: a stale request fails with `TEAM_ROLE_STALE_REVISION` and writes nothing, and an Agent that already joined a revision keeps it.

Other externally perceptible changes:

- The shipped `base` bundle mounts a `team-roles` row directly after `tool-agent-team`, so every Session of a profile built on that bundle reads one new fixed `team:roles` prompt section (about 70 words) and the system prompt gains a `TEAM_ROLES` section order.
- `PresetDefinition` accepts `internal?: boolean`, and `@deepseek-ai/dsh-agent-preset` accepts the matching config field. A preset marked internal is left out of the Remote `list` roster a person picks a Session preset from; `resolve`, `read`, `mount`, and the composition listing still reach it.
- Session formats do not change in this release: `team/task` records stay at version 2 and the `agentTeam` projection stays at state version 7. No stored Session, checkpoint, or task record needs migration.

Affected: profiles and patches that compose presets or render the preset roster, and deployments that bundle their own replacement for the base bundle patch.

## Migration

1. Run `pnpm install`, then start `dsh` and confirm it reports no missing plugin. A profile that builds on the shipped `base` bundle needs no edit.
2. A profile that composes its own plugin list instead of patching the shipped bundles should mount `@deepseek-ai/dsh-team-roles` after its Team rows when it wants role presets. The package resolves the plugin rows it compiles from its own manifest, so no additional row is needed for them.
3. A client that renders the preset roster needs no change. If it reads presets from another source, filter out any preset whose declaration sets `internal: true` when offering a Session preset.
4. Nothing edits roles yet: `ctx.teamRoles.update`, `reset`, `retryPreset`, and `list` are Remote methods without a shipped UI. Deployments that want to change a role before that UI lands must call the service.
