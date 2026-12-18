# Agent Note: `agent-team` owns the approval wait that blocks the waiting owner's task

Status: implemented

English | [中文](2026-12-18-team-task-wait-block.zh.md)

## Problem

A task owner can reach a tool call that needs a person's decision, such as a shell command the approval policy stops. While that request is pending, the task the owner holds still looks `in_progress` to every peer: a Lead may reassign it, a teammate may start work that depends on it, and a board reader sees progress where a person is actually deciding. Nothing connects a pending approval to a task, because `approval/request` carries the agent, the tool name, the call id, and a reason, and none of those name a team task.

Three questions decide the shape of a fix: which package registers the connection, at which position in the waterfalls it runs, and what happens when the connection fails given that a failure must not change whether a person is asked.

## Decision

[`agent-team`](../../../../packages/team/agent-team/src/wait-block.ts) registers the wait on both answerer waterfalls — `approval/request` and `user-questions/request` — and the task records the wait as a durable `blocked` revision.

- **Ownership.** The package that owns the task board also owns the relation between a wait and a task. Overserving approvals from `user-approval` would give that package a rule about task ownership for a behavior only Team compositions want; leaving the relation to a later dispatch package would make the annotation arrive only in compositions that mount it, and the board itself is what misreports progress.
- **Position.** Both listeners are global and registered with `prepend`, so the blocked revision exists before any other listener observes the request. A waterfall listener may claim a request by returning without calling `next()`, and a listener registered after such a claim never runs; the wait must also exist when the decision comes from another plugin or the fail-closed `'unavailable'` outcome.
- **The listener never decides.** It always calls `next()` exactly once and returns that outcome unchanged. Task state is not a permission, so this package cannot approve, refuse, or hold a request.
- **The wait is durable and self-describing.** A task blocked this way carries `blockedKind: 'waiting-approval'` and the reason it waits, so peers read the pause from the board rather than inferring it. A model request can select only `external` or `waiting-input`; `waiting-approval` is written by this wait alone.
- **Release returns to progress.** The release runs in `finally`, so it applies to a decision, a cancellation, an `'unavailable'` outcome, and a thrown answerer. It returns the task to `in_progress` under the same owner, because the owner still holds the task; the wait releases nothing. A task whose status or blocked kind changed meanwhile is left alone, so a concurrent completion, reassignment, unblock, or deletion is not overwritten.
- **One bounded retry.** A stale revision is retried once against the freshly read revision, and a second failure is logged instead of retried, so a wait cannot loop against a board that keeps moving.
- **Containment.** Every failure is logged at warning level; it never prevents `next()`, never changes the returned outcome, and never rejects the request. A block that cannot be committed leaves the task as it was and the person is still asked; a release that cannot be committed leaves the visible revision, which the read-then-mutate contract already covers.
- **Deployment choice.** `autoBlockOnApproval` defaults to false and writes nothing, so existing compositions keep their board unchanged. The shipped `web-app` bundle enables it, because a browser Session is where a person watches the board while an approval is pending.

## Alternatives considered

**Register the listener in `user-approval`.** The approval package would gain a dependency on the task board and a rule about task ownership, for a behavior only Team compositions want. Its contract stays useful to every other consumer exactly because it asks answerers and records the outcome, and nothing more.

**Keep the wait as transient host state instead of a task status.** No durable field and no transition matrix. Peers would then read a pause that no record carries, a projection or a restarted Host would lose it, and the board would still show progress while a person decides — the reporting problem this wait exists to fix.

**Refuse the tool call while the task is blocked.** A blocked task would stop the tool call from running, which needs no wait at all. It makes task readiness a permission decision, so a blocked dependency would be enforced twice — once by `claim` and once by approval — and a person could no longer approve a call the task board merely suspects.

**Register without `prepend`.** Load order would decide whether the wait exists before another listener claims the request, which makes the behavior depend on the composition rather than on the listener's contract.

**Block every task the Agent owns, or block on the Lead's behalf.** Marking tasks that are pending, completed, or failed invents a pause the owner never took, and annotating a peer's task turns an observation into a mutation. Only the waiting owner's in-progress tasks qualify.

## Testing

`packages/team/agent-team/tests/team.spec.ts` pins the recorded wait through both waterfalls, the return to `in_progress` under the same owner, the zero writes with the flag off, the tasks left alone because they changed first, the single retry after a stale revision, and a logged failure that still answers the request.

## Consequences

- **What it buys.** A peer reading the board sees that an owner is waiting on a person instead of assuming progress, and the owner keeps its task and its place in the record.
- **A long decision keeps a task blocked.** A person who leaves an approval open stops peers from claiming the task, which is the intent but can look like a stuck board; the blocked kind is what a Lead reads to tell it apart from a failure.
- **Prepend is a load-order assumption.** The guarantee depends on this listener being registered before any answerer that claims requests. A composition that registers a claiming answerer at the same `prepend` level depends on registration order instead.
- **Silent containment hides bugs.** Catching every failure keeps approvals working but can hide a broken task lookup indefinitely; the warnings are the only signal, so they name the transition and the task.
- **A failed block leaves a visible blocked revision.** The task is already visible when persistence is unconfirmed, so a reader must unblock it after reading, exactly as the task-board persistence contract requires.
