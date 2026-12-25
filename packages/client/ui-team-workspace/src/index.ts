/**
 * Agent Team workspace page, node half. The empty apply exists so the plugin
 * appears in the host cordis.yml / Loader; the browser half owns the page
 * through exports["./client"], discovered from the package.json dsh.client
 * declaration. The page reads and writes the Host's `teamWorkspaces` Remote, so
 * this package registers no namespace and no host-side behavior.
 */

/** Host plugin body — no host-side behavior for this surface plugin. */
export function apply(): void {}
