# Agent Note: A role edit that widens dangerous capabilities needs the person's confirmation

Status: implemented

English | [中文](2026-12-18-role-danger-capability-confirmation.zh.md)

## Problem

A role's capability switches decide what its agent may touch: `filesystem: 'readwrite'` writes files, `bash: true` runs shell commands, and `web: true` reaches the network. Raising one of them widens what every later agent of that role may do, in every Session, without another review. The record is edited through a service method, so the widening can come from a Host caller, a test, a future model tool, or a person in a client — and nothing distinguished "a person intended this" from "a caller changed a field".

The reverse direction has no such risk: lowering a capability narrows reach and can be undone, so demanding confirmation for it would train people to approve every edit without reading it.

## Decision

Confirmation is a property of the change, not of the operation, and the service — not the client — decides whether one is required.

**The service compares the two records.** Inside the role's serial slot, and before anything is written, `update` and `reset` compute the dangerous capabilities of the stored record and of the record the write would commit. The dangerous set is `filesystem: 'readwrite'`, `bash: true`, and `web: true`; `skills` and `model` are excluded, because reading skill catalogs grants no mutation and a model choice changes no reach. The set is computed by `teamRoleDangerousCapabilities` and its difference by `addedDangerousCapabilities`, both exported from `packages/team/team-roles/src/types.ts`. When the committed record's set is larger, the request must carry `confirmAddedCapabilities` naming exactly the capabilities that are added. A mismatch — a missing list, an extra name, a duplicate, or a stale dialog's list — fails with `team-roles/confirmation-required` and writes nothing, leaving the stored record and its `revision` unchanged. Lowering or keeping the set, or changing only `name`, `description`, or `instructions`, needs no confirmation.

**The refusal crosses the wire as a `RemoteError`.** The code is declared in `RemoteErrorDetailsMap` beside the request types, with details `{ added, confirmed }`; the exported constant `TEAM_ROLE_CONFIRMATION_REQUIRED` names that wire code for callers and tests. Only a `RemoteError` reaches a client: the Gateway folds any other exception into `gateway/internal`, so the other role failures (`TEAM_ROLE_NOT_FOUND`, `TEAM_ROLE_STALE_REVISION`, `TEAM_ROLE_RECORD_INVALID`) keep their local `TeamRoleError` codes and were not reclassified here.

**The rule covers `reset`.** Restoring the seed of `developer` or `tester` grants `bash` and a writable filesystem, so a reset can widen reach just as an edit can. The reset computes the added set against the stored record and demands the same confirmation.

**The client owns the words, the service owns the rule.** The role editor in `packages/client/ui-settings-team-roles` names each added capability with its consequence in locale-owned copy and shows its `RiskConfirmation` dialog. A widening edit is confirmed once: the card knows the local draft's added set from the role it read, sends the confirmed list with that same save, and treats the Host refusal as a backstop, opening the dialog on the capabilities the refusal reports. A reset cannot know the seed's capabilities — they belong to the Host — so it attempts the reset, receives `team-roles/confirmation-required` with the added set, opens the same dialog, and resends the confirmed reset. The controller exposes the refusal as its `{ next: 'confirm', added }` outcome, so a client cannot widen reach by forgetting the step and needs no copy of the built-in capabilities.

**The confirmation is not durable.** A role record is deployment configuration, not Session state, so the confirmation is a precondition the caller asserts rather than a stored field. The edit itself remains the durable fact.

## Alternatives considered

**Confirm in the client only.** The dialog would guard the shipped UI, and every other caller — a plugin, a script, a future tool — would bypass it. Putting the rule in the service makes the widening impossible to skip without lying about the capabilities, which the exact match catches.

**Confirm every edit.** One rule and no capability comparison. People approve without reading, the confirmation stops meaning "this widens reach", and the one edit that matters is buried among the harmless ones.

**Forbid dangerous capabilities on team roles.** No confirmation is needed if no role may run a shell. It removes the roles that do the work this feature exists for — `developer` and `tester` both need a shell — and would push deployments to a preset that has no record at all.

**Ask through `approval/request`.** The approval machinery already asks a person and records the outcome in a Session log. A role edit happens outside any Session, and recording a configuration decision in some Session's log would either invent a Session or leave the decision in a log nobody reads when they audit roles.

**Require confirmation through a separate `confirmRoleChange` call.** The client would resolve a challenge before calling `update`. It adds a second remote method and a token lifetime for a check the same request can carry, and a caller can still race the two calls so the challenge authorizes a different record revision than the one it submitted.

**Fail with a `TeamRoleError` code like the other role failures.** The code would never leave the Host, because the Gateway promotes only a `RemoteError`, so no client could open its dialog on the reported capabilities.

## Consequences

A role write that widens reach now fails unless the caller names the added capabilities exactly. The widening flow is two round trips — the refusal and then the confirmed write — while a narrowing or text-only edit stays one.

The refusal details make the client independent of the Host's seed content: a restore needs no client-side copy of the built-in capabilities, and a capability added to the dangerous set later is caught without a client change.

Confirmation fatigue is the cost of the check: keeping the dangerous set to three switches is what keeps it meaningful, and adding a fourth capability later needs the same argument the exclusions got here. A tool that always submits every dangerous name satisfies the rule while asking nobody; the rule protects the shipped UI and honest callers, not a caller that lies, and the exact match only prevents understating a change. No durable audit exists: after the edit, the record shows the capabilities but not who confirmed them — recording that history would extend the `team_roles` domain, which this decision leaves out. The dialog's wording lives with the client, so a new capability must add its copy in the same change or the dialog names a switch whose effect it cannot describe.

## Testing

`packages/team/team-roles/tests/roles.spec.ts` covers the refusal and its details, the exact-match success, a partial, extra, or duplicate list, lowering and keeping the set, text-only edits, and the reset cases. `packages/client/ui-settings-team-roles/tests/apply.client.spec.ts` covers the controller's confirmation outcome and that the confirmed list reaches the request only when one was confirmed; `page.client.spec.tsx` covers the dialog on a widening edit and on a widening restore. `scripts/generate-typert.ts` regenerated the `team-roles` Typert artifacts with the new request field, and `gen-cordis-catalog` refreshed the generated section of `docs/subsystems/agent-team.md`. The formatted section of this note is checked by `verify-agent-note-format` and its pair by `verify-translation-pairing`.
