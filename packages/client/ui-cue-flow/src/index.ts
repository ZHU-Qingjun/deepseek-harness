/**
 * CueFlow panel, node half. The host entry stays inert: the browser half owns
 * the sidebar launcher and main panel through exports["./client"], discovered
 * from the package.json dsh.client declaration.
 */

/** Host plugin body — no host-side behavior for this surface plugin. */
export function apply(): void {}
