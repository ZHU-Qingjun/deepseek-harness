# Agent Note: A team role is the durable entity and `role-<id>` is its derived preset

Status: implemented

English | [中文](2026-12-18-team-roles-derived-presets.zh.md)

## Problem

The team assistant needs specialists it can hand work to: one that scopes a request, one that designs the solution, one that implements it, and one that produces verification evidence. Until now a Session selects one of the shipped presets, and a preset is a YAML declaration installed with the profile. Three consequences made that the wrong place for a role.

- **A role is edited while the deployment runs.** A preset is a bundle patch: changing it means rewriting a profile file and reinstalling it. A deployment that wants to adjust a role's instructions between teams cannot do that from a running Host, and two concurrent edits have no compare-and-set.
- **A preset id is the recorded identity.** Every Session log records the preset id it ran under. Making the id depend on the editable parts — the name, the description — means a rename invalidates recorded Sessions, and recovery rejects a preset it can no longer find.
- **A role is not a preset.** The same role must reach many agents over time, each starting from the revision current at that moment, and a role records what the agent may touch (filesystem, shell, web, skills), not only which plugins run. Presets had no place for that data and nothing derived them.

A preset also cannot be the durable record for another reason: the preset registry audits and mounts a declaration once, so a role edit would have to either mutate a mounted tree in place or take over revision retention that the [preset registry](../../../../packages/preset/agent-preset-registry/README.md) already owns.

## Decision

A team role is a stored record, and the preset its agent runs under is compiled from that record on every mount.

- **One domain.** The [`team-roles` package](../../../../packages/team/team-roles/README.md) owns the `team_roles` domain (version 1, one `roles` table keyed by role id) and the `ctx.teamRoles` service. A record holds `id`, `revision`, `name`, `description`, `instructions`, and the capability switches `filesystem`, `bash`, `web`, `skills`, and `model`. The strict schema rejects an unknown field or an illegal capability word when the domain opens, so a record written by a newer shape cannot load as a quietly truncated role.
- **Four built-in roles.** `requirements`, `designer`, `developer`, and `tester` are seeded into an empty table at startup. A seed is written only when its record is missing, so an edit survives every later start; `reset` writes the seed content back under the same compare-and-set rule.
- **Edits are compare-and-set, then remount.** `update` and `reset` take the `expectedRevision` the caller read. A different stored revision fails with `TEAM_ROLE_STALE_REVISION` before anything is written. A committed record is written first and only then compiled, so the record is the commit point and no preset is ever ahead of it.
- **One serial slot per role.** The record write and the remount run in that role's slot, so two concurrent edits admit exactly one and the next edit sees the committed revision. Roles do not share a lock: editing one role never waits for another.
- **The preset is derived and internal.** `compileRolePreset` is a pure function from record to `PresetDefinition`: the role instructions as the persona prefix, agent instructions, time context, compaction, todo tracking, subagent controls, and the filesystem, shell, web, and skill rows the switches select. The id is fixed as `role-<id>` and the definition carries `internal: true`, so the Session preset roster omits it while `resolve`, `read`, and `mount` still reach it.
- **A running agent keeps its revision.** The remount replaces the preset for later mounts; the preset registry retains the replaced revision while an Agent is bound to it, so an agent that already started finishes under the instructions it joined.
- **A mount failure is contained, not rolled back.** If the compiled preset cannot register or activates with a pending row, the committed record stays, the failure is reported as `broken` on that role's view, and `retryPreset` mounts the current record again. `ready(presetId)` waits for an in-flight remount and reports whether the preset is usable, so a dispatcher mounts after an edit settles instead of racing it.
- **The compiled rows are this package's dependencies.** The Loader resolves a preset row from the location of the service that declares it, so every plugin package the compiler names is a dependency of `team-roles`. The alternative — resolving rows from the profile's manifest — would make each deployment responsible for a list the compiler owns.

The model reads one fixed `team:roles` prompt section: what a role is, which built-in roles exist, and that an agent keeps the definition it started with. The section names no record content, so an edit changes the next agent's persona and tools rather than model-facing prose that would drift from the records.

## Alternatives considered

**Edit preset declarations at runtime through a bundle patch.** The deployment would rewrite a profile file and reinstall it, which needs no new durable format. It has no compare-and-set, so two editors silently overwrite each other; it cannot be done for a single role in a running Host; and it makes every role change a profile change that a running Session cannot join.

**Store the role fields on the Agent rather than in a domain.** Each teammate would carry its own copy, which needs no shared record. Two teammates of one role could then disagree about the role's instructions, a restart would lose the definition, and a person could not edit "the role" — only one agent's copy of it.

**Name the preset after the role's name or description.** The id would be readable in a configuration file. It also changes on every rename, and Session logs record the id, so renaming a role would strand every recorded Session that ran under it; the fixed `role-<id>` keeps a rename a display change.

**Mount role presets as ordinary selectable presets.** A person could start a Session directly as `developer`. It offers a second way to become a role agent that bypasses the record's revision at dispatch time, and it presents one preset per role in a picker meant for whole-Session compositions. The `internal` flag keeps one door.

**Roll the record back when the preset fails to mount.** A failed mount would leave the previous record in force. A mount failure is usually a transient composition problem (a missing service, a duplicated id), and rolling back would discard an edit the caller was told was accepted, change the revision under a caller that already holds it, and hide the failure behind an unchanged role.

**One global edit lock.** It needs no per-role bookkeeping. It serializes unrelated roles, so an edit of `tester` waits behind an edit of `developer` and their failures.

**Let the model edit roles now.** A `role_update` tool would ship the write path with the read path. The tool set that dispatches to roles does not exist yet, so an edit tool would be the only way to reach a mechanism no Session can use; the service API is the seam that tool will call.

## Consequences

An edit is accepted only against the current revision, and a running teammate keeps the instructions and tools it joined until it finishes; the [role tests](../../../../packages/team/team-roles/tests/roles.spec.ts) pin seeding, restart, the concurrent compare-and-set, an illegal capability word, the id/key contradiction, a mount failure and its recovery, reset, and the prompt section, and [the agent-revision test](../../../../packages/team/team-roles/tests/agent-revision.spec.ts) mounts a real Agent under `role-developer`, edits the role, and shows the running Agent keeping the old persona while a later Agent reads the new one. Compiled rows are covered table-driven in [the compiler test](../../../../packages/team/team-roles/tests/compiler.spec.ts).

The roster rule is now the preset registry's: `internal` is the only field that hides a definition from the roster, and it hides nothing else. The [preset registry tests](../../../../packages/preset/agent-preset-registry/tests/registry.spec.ts) pin that an internal preset stays resolvable, readable, and mountable.

The deployment gains a storage domain and a model-visible prompt section. A Session that mounts `team-roles` reads one fixed section, and its reusable request prefix no longer matches a composition without the package; the [upgrade guide](../../../../docs/upgrade-guide/v0.3.0-rc.4/agent-team-roles-task-status/guide.md) records that, together with the row the base bundle mounts.

Deliberate gaps: a role cannot be deleted (no record removal operation ships, and a private removal path waits for the operation that will own it), `capabilities.model` is stored but generates no row, and nothing assigns a role to a task yet — those belong to the dispatch work, which [the task v3 proposal](../../proposed/architecture/2026-12-18-team-task-v3-checkpoint-format.md) assumes.
