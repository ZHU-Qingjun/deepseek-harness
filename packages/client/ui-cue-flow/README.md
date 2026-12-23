---
description: "CueFlow panel for the dsh web client: a sidebar launcher and a main panel that list the workspace's files as predicted change points in flow order."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-cue-flow

English | [中文](README.zh.md)

## Summary

CueFlow is a panel modeled on Trae CN's CueFlow view. It sits in the fixed sidebar launcher region and opens a main panel listing the workspace files of the Session currently shown in the main view, one per row, with a current point, per-point acceptance and a toolbar for refreshing and accepting every point.

The panel reads the workspace root through the `workspaceFiles` Remote and writes nothing. Rows are derived from the listed file names; they are not the comments or edits that a real Cue-Pro model would predict.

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

Open the sidebar **CueFlow** entry. The panel shows the predicted flow summary, the current step, and every change point. Click a row or its number to make it current, use **Accept** or **Reject** to mark it processed, or **Accept all** to mark every point processed. **Previous** and **Next** move the current point with wrap-around. **Refresh** re-lists the workspace root.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

- `src/client/index.ts` registers the sidebar row in `sidebar.panellist.fixed` and the panel in the `main` keyed slot under the `cue-flow` id.
- `src/client/flow-controller.ts` owns the snapshot store, derives points from the workspace listing, and holds the accept/reject/navigation actions.
- `src/client/CueFlowPage.tsx` renders the panel with the host theme tokens and locale dictionaries.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ui-sidebar](../ui-sidebar/README.md) — the navigation shell and its `sidebar.panellist.fixed` launcher list.
- [ui-layout](../ui-layout/README.md) — the layout owner whose `main` keyed slot renders the selected panel.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package is a browser-side panel that registers no model surface.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- A change point is one listed file name, not a diff; acceptance marks the point processed locally and never writes files.
- The listing is read only when the panel refreshes, not on every workspace change.
- No keyboard command registers the panel; use the sidebar row.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
