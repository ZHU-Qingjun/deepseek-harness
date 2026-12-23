---
description: "Define durable team roles and the role-<id> Agent presets derived from them."
kind: "package-reference"
---

# @deepseek-ai/dsh-team-roles

English | [中文](README.zh.md)

## Summary

`dsh-team-roles` stores the roles a team assistant delegates to — `requirements`, `designer`, `developer`, and `tester` ship built in — and compiles each stored record into the agent preset `role-<id>` that its agent runs under. Edit a role once and every later teammate of that role starts with the new instructions and tool capabilities, while agents already running keep the revision they joined. Records are compare-and-set on `revision`, so two concurrent edits cannot silently overwrite each other. The derived presets are internal: they never appear in the preset picker a person chooses from.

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

Mount the row in a composition that already provides a storage backend, the preset registry, and the system prompt service; the shipped base bundle does this after `tool-agent-team`.

### When to choose it

Choose it when agents should be specialists whose instructions and capabilities a deployment owns, rather than one preset everyone shares. The package owns the role records and their derived presets; the tools that list and dispatch to a role live in [`tool-team-roles`](../tool-team-roles/README.md), and whom a task names remains the Lead's decision. Without this package a Session selects any preset in the roster directly, and no role record exists.

### Minimal configuration

```yaml
- id: team-roles
  name: '@deepseek-ai/dsh-team-roles'
```

The plugin has no configuration fields; every value lives in the stored records and is edited through the service. The package resolves the plugin rows it compiles from its own manifest, so a composition that mounts it needs no rows for `dsh-persona`, `dsh-tool-fs`, or the other compiled plugins.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Startup opens the `team_roles` domain (version 1, one `roles` table keyed by `TeamRoleId`), rejects a stored record whose `id` contradicts its key, writes each missing built-in role, and mounts one derived preset per record. The record is the single source of truth: nothing edits a preset directly, and no preset outlives the record it was compiled from.

An edit or reset is a transaction. Inside the role's serial slot, the record is written with a compare-and-set on `revision` — a wrong `expectedRevision` fails with `TEAM_ROLE_STALE_REVISION` and writes nothing — and only then is the compiled preset replaced: the previous revision unmounts, the new one mounts, and its activation diagnostics are recorded. A mount failure does not roll the record back; the role view reports `broken` until `retryPreset` mounts it. `ready(presetId)` waits for an in-flight remount so a dispatcher mounts after the edit settles.

A write that widens reach must carry the person's confirmation. Before the record is committed, the service compares the dangerous capabilities of the stored record with those of the record the write would commit: the set is `filesystem: 'readwrite'`, `bash: true`, and `web: true`. `skills` and `model` stay out because reading a skill catalog grants no mutation and a model choice changes no reach. When the set grows, `update` and `reset` require `confirmAddedCapabilities` to name exactly the added capabilities — a missing list, an extra name, a duplicate, or a stale dialog's list fails with `team-roles/confirmation-required` (a `RemoteError` carrying `added` and `confirmed` in its details) and leaves the record and its `revision` unchanged. Lowering or keeping the set, or editing only `name`, `description`, or `instructions`, needs no confirmation. `TEAM_ROLE_CONFIRMATION_REQUIRED` is the exported constant naming that wire code. The rule lives in the service, so the client dialog is one caller among any: a Host caller or a future model tool cannot widen reach without naming the capabilities it adds.

The compiler is a pure function of the record. Base rows give every role agent the same context — role instructions as the persona prefix, agent instructions, time context, compaction, todo tracking, subagent controls — and the capability switches select the remaining rows.

| Source | Role |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `TeamRoleRegistry` service, edit transactions, preset remounting |
| [`src/spec.ts`](src/spec.ts) | `team_roles` domain and the strict record schema |
| [`src/compiler.ts`](src/compiler.ts) | Record → `PresetDefinition` rows |
| [`src/defaults.ts`](src/defaults.ts) | The four built-in roles and the seed lookup |
| [`src/types.ts`](src/types.ts) | Branded role id, record, capability switches, and client view |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Agent Teams subsystem](../../../docs/subsystems/agent-team.md#roles) — how roles relate to the shared task board.
- [Preset registry](../../preset/agent-preset-registry/README.md) — mounting, revisions, and the internal-preset roster rule.
- [Team group](../README.md) — the packages a team composition mounts.

-----

<a id="model-experience"></a>
## Model Experience

### Role prompt section

#### What the model sees

Every Session whose composition mounts this package reads one fixed `team:roles` prompt section: the built-in role names, that each role carries its own instructions and selects its own filesystem, shell, web, and skill reach, and that a role's agent keeps the definition it started with. The section names no record content, so editing a role changes the agent's persona and tools, not this text.

#### Token effect

A fixed prompt section of about 70 words, identical in every Session of the deployment, plus the role instructions inside the persona prefix of a role agent.

#### KV Cache effect

The section is part of the reusable request prefix and stays stable across turns; an edit changes the persona of the next role agent only.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

These limits describe what a deployment cannot do with roles yet and where the current behavior stops.

- **No role editing tools** — the model can list and dispatch to roles, but cannot create, edit, or reset one; only a Host caller reaches the service, and the shipped composition exposes no such command.
- **No task names a role** — a task record does not require a role, and no automatic dispatch exists; the Lead chooses the role at delegation time with `delegate_to_role`.
- **No deletion** — a record can be updated and reset but not removed; a private removal path exists for the operation that will own it.
- **Edits do not migrate running agents** — an agent keeps the revision it joined for its lifetime, so an operator must wait for a teammate to finish before an edit reaches it.
- **A model choice applies only at dispatch** — `capabilities.model` generates no plugin row; [`delegate_to_role`](../tool-team-roles/README.md) passes it to the child as its initial model and accepts an override only while the capability is declared.
- **Mount failures are reported, not repaired** — a preset that cannot mount leaves the record committed and reports `broken` until `retryPreset` is called.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The compiled rows name plugin packages that this package declares as dependencies, because the Loader resolves them from this package's location. Adding a row to a compiled preset therefore adds a dependency here, and the base bundle keeps the single `team-roles` mount.

</details>
