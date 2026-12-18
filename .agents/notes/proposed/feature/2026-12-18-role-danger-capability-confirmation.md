# Agent Note: A role edit that widens dangerous capabilities needs the person's confirmation

Status: proposed

English | [中文](2026-12-18-role-danger-capability-confirmation.zh.md)

## Problem

A role's capability switches decide what its agent may touch: `filesystem: 'readwrite'` writes files, `bash: true` runs shell commands, and `web: true` reaches the network. Raising one of them widens what every later agent of that role may do, in every Session, without another review. The record is edited through a service method, so the widening can come from a Host caller, a test, a future model tool, or a person in a client — and nothing today distinguishes "a person intended this" from "a caller changed a field".

The reverse direction has no such risk: lowering a capability narrows reach and can be undone, so demanding confirmation for it would train people to approve every edit without reading it.

## Proposal

Confirmation is a property of the change, not of the operation, and the service — not the client — decides whether one is required.

- **The service compares the two records.** Before writing, `update` and `reset` compute the dangerous capabilities of the stored record and of the record that would be committed. The dangerous set is `filesystem: 'readwrite'`, `bash: true`, and `web: true`; `skills` and `model` are excluded, because reading skill catalogs grants no mutation and a model choice changes no reach. When the committed record's set is larger than the stored record's set, the request must carry `confirmAddedCapabilities` naming exactly the capabilities that are added. A mismatch — including a missing list, an extra name, or a stale dialog's list — fails with `TEAM_ROLE_CONFIRMATION_REQUIRED` and writes nothing.
- **The rule covers `reset`.** Restoring the seed of `developer` or `tester` grants `bash` and readwrite files, so a reset can widen reach just as an edit can. A reset that only lowers or keeps the set needs no confirmation.
- **Lowering and keeping need no confirmation.** Removing `bash`, narrowing the filesystem to `read` or `none`, or clearing `web` is always accepted. So is an edit that leaves the dangerous set unchanged, such as changing instructions or a description.
- **Exact matching.** The service compares the submitted list with the computed set instead of trusting a superset, so a client that confirms "bash" on a dialog that also silently added `web` is refused. A person's dialog and the committed change therefore name the same capabilities, and a stale dialog cannot authorize a change it never showed.
- **The client owns the words, the service owns the rule.** The role editor (a later phase) names each added capability with its consequence in locale-owned copy, then submits the confirmed list. The service error reports which capabilities the request failed to confirm, so a client cannot widen reach by forgetting the step; a model-facing role tool must forward a person's confirmation and never synthesize one.
- **The confirmation is not durable.** A role record is deployment configuration, not Session state, so the confirmation is a precondition the caller asserts rather than a record. The edit itself remains the durable fact; an audit trail of who confirmed what would be a separate decision about the `team_roles` domain.

## Alternatives considered

**Confirm in the client only.** The dialog would guard the shipped UI, and every other caller — a plugin, a script, a future tool — would bypass it. Putting the rule in the service makes the widening impossible to skip without lying about the capabilities, which the exact match catches.

**Confirm every edit.** One rule and no capability comparison. People approve without reading, the confirmation stops meaning "this widens reach", and the one edit that matters is buried among the harmless ones.

**Forbid dangerous capabilities on team roles.** No confirmation is needed if no role may run a shell. It removes the roles that do the work this feature exists for — `developer` and `tester` both need a shell — and would push deployments to a preset that has no record at all.

**Ask through `approval/request`.** The approval machinery already asks a person and records the outcome in a Session log. A role edit happens outside any Session, and recording a configuration decision in some Session's log would either invent a Session or leave the decision in a log nobody reads when they audit roles.

**Require confirmation through a separate `confirmRoleChange` call.** The client would resolve a challenge before calling `update`. It adds a second remote method and a token lifetime for a check the same request can carry, and a caller can still race the two calls so the challenge authorizes a different record revision than the one it submitted.

## Acceptance criteria

- A `filesystem: 'readwrite'`, `bash: true`, or `web: true` capability that the committed record gains fails the edit with `TEAM_ROLE_CONFIRMATION_REQUIRED`, names the added capabilities, and leaves the record and its `revision` unchanged.
- The same edit succeeds when `confirmAddedCapabilities` names exactly the added dangerous capabilities, and the committed record carries them.
- Removing or keeping every dangerous capability succeeds with no confirmation list, as does an edit that changes only `name`, `description`, or `instructions`.
- A `reset` that grants a dangerous capability the stored record lacks fails without confirmation and succeeds with it.
- A submitted list that names a capability the change did not add, or omits one it did, fails with the same code.
- The package README documents the code and the excluded capabilities, and the model-facing role tool (later phase) forwards a person's confirmation rather than generating one.

## Risks

- **Confirmation fatigue.** Keeping the dangerous set to three switches is what keeps the check meaningful; adding a fourth capability later needs the same argument the exclusions got here.
- **A blanket list defeats the intent.** A tool that always submits every dangerous name satisfies the rule while asking nobody. The rule protects the shipped UI and honest callers, not a caller that lies; the exact match only prevents understating a change.
- **No durable audit.** After the edit, the record shows the capabilities but not who confirmed them. A deployment that needs that history would extend the domain, which this proposal deliberately leaves out.
- **Localized consequence text can lag.** The dialog's wording lives with the client, so a new capability must add its copy in the same change or the dialog will name a switch whose effect it cannot describe.
