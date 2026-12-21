/**
 * Ids of the roles the Host seeds. Spelled here rather than imported: a client
 * package must not depend on a Host package, and a seeded role is the only kind
 * `reset` restores.
 */

/** Built-in role ids, in the order the Host seeds them. */
export const BUILT_IN_ROLE_IDS: ReadonlySet<string> = new Set(['requirements', 'designer', 'developer', 'tester'])
