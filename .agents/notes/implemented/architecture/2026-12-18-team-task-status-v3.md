# Agent Note: `team/task` version 3 and `agentTeam` state version 8 keep version 2 readable and rebuild old checkpoints

Status: implemented

English | [中文](2026-12-18-team-task-status-v3.zh.md)

## Problem

A task board whose only outcomes are pending, in progress, completed, and deleted cannot say why work is not moving. Two situations need a durable answer on the board: a task parked behind an obstacle or a person, and a task whose attempt failed and needs a decision. The current durable forms cannot carry either:

- **`team/task` records are version 2.** Each record is one complete [`TeamTaskSnapshot`](../../../../packages/team/agent-team/src/types.ts), and the projection reader rejects any other version with `unsupported Agent Teams event version`. A parked or failed task needs new fields, and adding them to version 2 would make two different records share one discriminator: a version 2 reader would decode a version 3 record with the new fields missing and trim unknown fields silently.
- **The `agentTeam` projection caches its state.** Its `stateVersion` is 7, and the [projection cache](../../../../packages/session/session-projection-cache/README.md) stores folded rows between Host starts. A stored row is a derived read model, so a new projection shape must not be read from a row written under the old version — and must not be migrated in place either, because a migration of a derived row is a second implementation of the fold.
- **Recorded Session logs outlive the build.** A log written by the current release contains version 2 records, and the next release must read them; a log written by the next release will be opened by the current release in a downgrade attempt that fails today, and that failure has to stay loud rather than become a silently empty board.

## Decision

`team/task` gains version 3 and the `agentTeam` projection gains state version 8, with one compatibility rule for each generation.

- **Version 3 adds the blocked and failed annotations.** A version 3 record carries every version 2 field plus optional `ownerRole`, `blockedKind`, `blockedReason`, and `failure`. Two schema refinements keep the status and its annotations inseparable: `blockedKind` and `blockedReason` are present exactly while the status is `blocked`, and `failure` is present exactly while it is `failed`.
- **`ownerRole` is display data.** It records the owner's composed Agent preset when one is observable at assignment. It never authorizes a mutation, so a task whose owner has no observable preset records no role rather than becoming unassignable.
- **Readers dispatch on the version literal.** The event map is a union of version 2 and version 3 records, each with its own strict schema, and the projection folds both. A version 2 record folds with no annotation; a version 3 record folds with its recorded ones. A version the reader does not know keeps failing with `unsupported Agent Teams event version`, so an older build opening a newer log stops instead of showing an empty board.
- **Only a new mutation writes version 3.** An existing task re-recorded by an edit after the upgrade is written as version 3 with its current fields, so the log holds both generations for a time. Nothing rewrites an earlier record in place, and no committed generation is deleted.
- **State version 8 carries the annotations in the view.** `TeamTaskView` and the folded state gain the four optional fields, so the task panel and the task tools read one source. A cached row whose `stateVersion` is not 8 is discarded and the projection is folded from the log again; no row is migrated in place, and a row is never read by a state version it was not written under.

## Alternatives considered

**Add the optional fields to version 2.** No new discriminator and no reader union. A version 2 reader would accept the record and drop fields it does not know, so an older build would show a blocked task as in progress and a failed task as unfinished; that is exactly the silent misinterpretation a version bump exists to prevent.

**Migrate the cached projection rows from state version 7 to 8.** A stored row would become readable without a refold. It makes the migration a second copy of the fold logic that must stay correct against the log, for a cache that exists only to avoid the refold; discarding the row costs one fold per Session after the upgrade.

**Keep `stateVersion` 7 and add the fields to the projection state.** The projection contract says a stored row of an earlier version is refolded; keeping the version while changing the shape makes that rule untrue and lets a row written by the previous build be read as the new shape.

**Delete version 2 support when version 3 lands.** One schema, one fold path. It makes every Session recorded before the upgrade unreadable, including sessions a user still resumes, which no migration can repair because the records are immutable.

**Model a parked task as a flag on an in-progress task.** No status change, no transition matrix. Peers filter the board by one more boolean, `claim` and `complete` still admit the task, and readiness cannot separate "waiting for a person" from "being worked on"; a status peers already filter is the form every other task state uses.

## Testing

`packages/team/agent-team/tests/projection-events.spec.ts` pins version 2 decoding without annotations, version 3 decoding with them, the rejections of contradictory annotations, and the discard-and-refold of a version 7 checkpoint. `packages/team/agent-team/tests/team.spec.ts` pins that every new mutation appends a version 3 record.

## Consequences

- **What it buys.** A blocked or failed task is readable from the durable record, so a board, a projection, and a restarted Host all report the same state, and an older log keeps decoding.
- **No downgrade.** A user who opens a Session upgraded by this release with the previous release loses the board for that Session: the reader stops at the unknown version. That is the same guarantee every event version bump in this repository carries, and the release's upgrade guide states it.
- **Two generations in one log.** Code that reads the raw event stream rather than the projection sees both versions for a while. Every such reader must go through the shared schema union instead of matching `version: 2` itself.
- **Refold cost.** Every Session with a cached row folds once after the upgrade; a very long task history makes that fold part of first-open latency.
- **Annotations are optional in the view.** A consumer that switches on the status must treat the four fields as optional, because a version 2 task carries none of them.
