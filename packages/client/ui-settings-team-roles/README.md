---
description: "The team-roles settings page on the dsh web client's Plugins page: the built-in roles, their instructions and capability switches, and the preset each role derives."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-team-roles

English | [中文](README.zh.md)

## Summary

Open **Plugins** in the sidebar and select **Team roles** in the Official group to read every role this deployment runs, edit the name, description, instructions, and capability switches one role grants, restore a built-in role, and retry a derived preset that failed to mount. Edits apply to agents started afterwards; a running member keeps the definition it started with. The page exists while the Host serves the `teamRoles` Remote.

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

Each role card shows its name, description, capability tags, a **Built-in** badge, and a diagnostic when its derived preset cannot compose an agent. **Edit** opens the form: name, description, instructions, file access (none, read-only, read and write), shell commands, web access, skills, and an optional model. Saving a change that adds a dangerous capability — read and write files, shell commands, or web access — asks for an explicit acknowledgement first. **Restore defaults** on a built-in role discards its edits behind a confirmation. **Retry mount** appears while a role's preset fails to compose. A save against a revision someone else already moved shows the stale notice, and **Reload** reads the roles again.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The Host half is an empty `apply`, present only so the package holds a Loader row the client module system serves the browser half for. The browser half registers `TeamRolesPage` into the Plugins page's `plugins.item` slot while `remote.teamRoles` exists, and keeps the page state in `TeamRolesController`: one `teamRoles/list` read fills the cards, and `teamRoles/update`, `teamRoles/reset`, and `teamRoles/retryPreset` calls fold their outcomes back into the same state. A write carries the revision the page read, so the Host rejects a stale edit with `TEAM_ROLE_STALE_REVISION` and the card asks for a reload instead of overwriting. Each card owns its draft form, its risk acknowledgement, and its restore confirmation. Built-in role ids are spelled in `builtin-roles.ts` because a client package must not depend on a Host package.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ui-plugin-manager](../ui-plugin-manager/README.md) — the Plugins page and the `plugins.item` slot the page registers into.
- [team-roles](../../team/team-roles/README.md) — the Host registry, its records, and the presets derived from them.
- [ui-primitives](../ui-primitives/README.md) — the buttons, inputs, switches, and confirmation dialogs the page renders.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the presets compiled from the records it edits: a role's instructions become the persona prefix of every agent dispatched to that role after the edit.

#### KV Cache effect

None; this package neither assembles nor sends a provider request. Changing a role's instructions changes the prefix of the next agent started under it, which invalidates that agent's cache from its first request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Role names on task rows refresh with the connection** — the shared-tasks and subagent surfaces read the role catalogue once per connection, so a rename shows there after a reconnect rather than immediately.
- **No create or delete** — the page edits the four seeded roles; adding a role stays a Host-side operation.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
