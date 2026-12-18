# Agent Note: The role dispatch plugin owns the auto-block hook on `approval/request`

Status: proposed

English | [中文](2026-12-18-team-approval-auto-block-hook.zh.md)

## Problem

A role agent can reach a tool call that needs a person's decision, such as a shell command the approval policy stops. While that request is pending, the task the agent holds still looks `in_progress` to every peer: a Lead may reassign it, a teammate may start work that depends on it, and a board reader sees progress where a person is actually deciding. Nothing today connects a pending approval to the task the asking agent holds, because `approval/request` carries the agent, the tool name, the call id, and a reason, and none of those name a team task.

Three questions decide the shape of a fix, and none of them is answered by the existing packages. Who registers the connection between a pending approval and a task? At which position in the `approval/request` waterfall does it run? And what happens when that connection fails, given that a failure must not change whether a person is asked?

## Proposal

The plugin that binds a task to a role — the forthcoming `tool-team-roles` — registers one `approval/request` listener and owns it.

- **Ownership.** The listener needs both facts: the approval request, and the task the asking agent currently holds. Only the dispatch plugin knows the second, and the first arrives through an event that any plugin may observe. Registering it there keeps [`user-approval`](../../../../packages/interaction/user-approval/README.md) independent of Team, and keeps [`agent-team`](../../../../packages/team/agent-team/README.md) independent of approvals: neither package gains an import, an event dependency, or a rule about the other.
- **Position.** It registers with `{ prepend: true }`, so the hold exists before any other listener sees the request. A waterfall listener may claim a request by returning without calling `next()`; a listener registered after such a claim never runs at all. The hold must exist whether the decision comes from a person, another plugin, or the fail-closed `'unavailable'` outcome, so it has to run first.
- **Shape.** The listener takes the hold on the asking agent's task, calls `next()` exactly once, and returns that outcome unchanged. It never answers the request itself: the decision about a tool call belongs to the approval policy and the person, and task state must not become a permission.
- **Release.** The release runs in `finally`, so the hold lifts for a decision, a cancellation, an `'unavailable'` outcome, an aborted `signal`, and an answerer that throws. It is keyed by the request's `callId`, so a repeated request for one call reuses one hold and lifts it once.
- **Containment.** Every failure inside the listener is caught and logged at warning level; it never prevents `next()`, never changes the returned outcome, and never rejects the request. A hold that cannot be taken means the task stays as it was and the person is still asked. A release that fails leaves a hold behind that the plugin drops when the owning Agent's Session ends or the plugin unloads, so a failed release cannot outlive the request it belonged to.
- **Observability.** The hold is transient host state, not a durable field: the task record keeps its status, `revision`, and owner. Because it is not model-visible, it needs no session event; a model-visible board entry that says "waiting for a decision" would have to be derived from the logged `approval/asked` window instead, which is a separate decision for the [task v3 format](2026-12-18-team-task-v3-checkpoint-format.md).

## Alternatives considered

**Register the listener in `user-approval`.** The approval package would gain a dependency on the task board and a rule about task ownership, for a behavior only Team compositions want. Its contract stays useful to every other consumer exactly because it asks answerers and records the outcome, and nothing more.

**Register the listener in `agent-team`.** agent-team owns the task board and could observe approvals without a new package. It would then import the approval event protocol and know which agent is waiting on a person, which is the coupling this repository keeps out of the coordination package.

**Refuse the tool call while the task is blocked.** A task in a blocked state would stop the tool call from running, which needs no hold at all. It makes task readiness a permission decision, so a blocked dependency would be enforced twice — once by `claim` and once by approval — and a person could no longer approve a call the task board merely suspects.

**Add a durable `blocked` task status.** Peers would read the pause from the record. It changes the status machine and the durable snapshot for a condition that is both temporary and already logged as an approval window, and it needs a second transition to undo the pause on every outcome, including a crash during the request.

**Listen after the decision settles.** A listener on the decision would record the outcome without holding a request open. The whole point is the pending window, so a listener that runs after the decision has nothing to block.

**Register without `prepend`.** Load order would decide whether the hold is taken before another listener claims the request, which makes the behavior depend on the composition rather than on the listener's contract.

## Acceptance criteria

- While an approval request from a role agent is pending, that agent's task is auto-blocked before any other `approval/request` listener observes the request.
- The hold lifts exactly once for each of: an approval outcome, a cancellation, a thrown answerer, and a plugin unload during a pending request.
- An exception inside the hold, the release, or the task lookup is logged and leaves the approval outcome, `next()` dispatch, and the response identical to a run without the listener.
- A listener registered after this one that claims the request still sees the hold taken before it ran.
- No task record, `revision`, owner, or projection field changes because of the hold.
- Unloading the plugin during a pending request leaves no hold and no unhandled rejection.

## Risks

- **A long decision keeps a task blocked.** A person who leaves an approval open stops peers from claiming the task, which is the intent but can look like a stuck board; the hold has to be visible where a Lead looks for stuck work.
- **Prepend is a load-order assumption.** The guarantee depends on the listener being registered before any answerer that claims requests. A composition that registers a claiming answerer at the same `prepend` level depends on registration order instead.
- **Silent containment hides bugs.** Catching every failure keeps approvals working but can hide a broken task lookup indefinitely; the warnings are the only signal, so they must name the Session and the call.
- **Unload while a request is pending.** The plugin must release outstanding holds on dispose, or a reloaded composition inherits a task that no listener will ever unblock.
- **Two owners of one task.** A Lead reassigning a task during the pending window can leave a hold attached to the previous owner; the release is keyed by the call, not by the owner, so the reassigned task is not blocked afterwards.
