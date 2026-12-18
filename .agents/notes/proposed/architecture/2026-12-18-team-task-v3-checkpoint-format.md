# Agent Note: `team/task` version 3 and `agentTeam` state version 8 keep version 2 readable and rebuild old checkpoints

Status: proposed

English | [中文](2026-12-18-team-task-v3-checkpoint-format.zh.md)

## Problem

Role-bound dispatch needs the task board to name the role a task requires. The current durable forms cannot carry that:

- **`team/task` records are version 2.** Each record is one complete [`TeamTaskSnapshot`](../../../../packages/team/agent-team/src/types.ts), and the projection reader rejects any other version with `unsupported Agent Teams event version`. A task that names its role needs a new field, and adding it to version 2 would make two different records share one discriminator: a version 2 reader would decode a version 2 record with the field missing and trim an unknown field silently.
- **The `agentTeam` projection caches its state.** Its `stateVersion` is 7, and the [projection cache](../../../../packages/session/session-projection-cache/README.md) stores folded rows between Host starts. A stored row is a derived read model, so a new projection shape must not be read from a row written under the old version — and must not be migrated in place either, because a migration of a derived row is a second implementation of the fold.
- **Recorded Session logs outlive the build.** A log written by the current release contains version 2 records, and the next release must read them; a log written by the next release will be opened by the current release in a downgrade attempt that fails today, and that failure has to stay loud rather than become a silently empty board.

## Proposal

`team/task` gains version 3 and the `agentTeam` projection gains state version 8, with one compatibility rule for each generation.

- **Version 3 adds the role a task requires.** A version 3 record carries every version 2 field plus `role?: TeamRoleId`; absent means the task constrains no role. The role id refers to the `team_roles` domain owned by [`team-roles`](../../../../packages/team/team-roles/README.md), never to a derived preset id, so a task keeps naming its role after the role's preset is recompiled.
- **Readers dispatch on the version literal.** The event map becomes a union of version 2 and version 3 records, each with its own strict schema, and the projection folds both. A version 2 record folds with no role; a version 3 record folds with the recorded role. A version the reader does not know keeps failing with `unsupported Agent Teams event version`, so an older build opening a newer log stops instead of showing an empty board.
- **Only a new mutation writes version 3.** An existing task re-recorded by an edit after the upgrade is written as version 3 with its current fields, so the log holds both generations for a time. Nothing rewrites an earlier record in place, and no committed generation is deleted.
- **State version 8 carries the role in the view.** `TeamTaskView` and the folded state gain the role, so the task panel and the dispatch tool read one source. A cached row whose `stateVersion` is not 8 is discarded and the projection is folded from the log again; no row is migrated in place, and a row is never read by a state version it was not written under.
- **A role the domain no longer has is a reported failure.** The projection reads role ids, not role records, so a task naming an absent role keeps that id and the projection reports it through the existing `failure` field instead of dropping the field or the task. Recreating the role clears it on the next fold.
- **Both SDKs and the format documentation move in the same change.** The TypeScript and Python SDK expected outputs, `docs/subsystems/agent-team.md`, and the session-format catalog are updated with the record shape, because a persisted wire form is not a package-internal detail.

## Alternatives considered

**Add `role` to version 2 as an optional field.** No new discriminator and no reader union. A version 2 reader would accept the record and drop a field it does not know, so an older build would show a task without the role it requires and a dispatcher would treat it as unconstrained; that is exactly the silent misinterpretation a version bump exists to prevent.

**Migrate the cached projection rows from state version 7 to 8.** A stored row would become readable without a refold. It makes the migration a second copy of the fold logic that must stay correct against the log, for a cache that exists only to avoid the refold; discarding the row costs one fold per Session after the upgrade.

**Reference the derived preset id on the task instead of the role id.** The dispatcher could mount the preset without a role lookup. A preset id dies with the role's recompilation, so deleting a role and recreating it with the same id would silently bind old tasks to the new definition, and the task board would hold a second source of role identity.

**Keep `stateVersion` 7 and add the field to the projection state.** The projection contract says a stored row of an earlier version is refolded; keeping the version while changing the shape makes that rule untrue and lets a row written by the previous build be read as the new shape.

**Delete version 2 support when version 3 lands.** One schema, one fold path. It makes every Session recorded before the upgrade unreadable, including sessions a user still resumes, which no migration can repair because the records are immutable.

## Acceptance criteria

- A Session log that contains only version 2 `team/task` records folds to the same board as before the change, with no role on any task.
- A version 3 record folds with its role; a task edited after the upgrade is written as version 3 and earlier records stay version 2 in the same log.
- A cached `agentTeam` row with `stateVersion` 7 is discarded and refolded; the resulting row is written with `stateVersion` 8, and no migration code exists.
- An unknown `team/task` version fails with `unsupported Agent Teams event version` rather than folding an empty board.
- A task naming a role the `team_roles` domain does not hold appears with that role id and a reported `failure`; creating the role clears the failure on the next fold.
- The TypeScript and Python SDK expected outputs, the subsystem page, and the session-format catalog show the version 3 record and the version 8 projection in the same change.

## Risks

- **No downgrade.** A user who opens a Session upgraded by this release with the previous release loses the board for that Session: the reader stops at the unknown version. That is the same guarantee every event version bump in this repository carries, and it must be stated in the release's upgrade guide.
- **Two generations in one log.** Code that reads the raw event stream rather than the projection sees both versions for a while. Every such reader must go through the shared schema union instead of matching `version: 2` itself.
- **Refold cost.** Every Session with a cached row folds once after the upgrade; a very long task history makes that fold part of first-open latency.
- **Role identity outlives its definition.** A task keeps a role id that may name nothing, so the failure report is the only signal; a board that hides `failure` would show a task whose dispatch cannot resolve.
