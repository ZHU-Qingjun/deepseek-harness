// @vitest-environment jsdom
/**
 * The team-roles row inside the assembled web client: it takes its own
 * navigation region after the panel list and its More menu and before the
 * workspace browser, selecting it renders the role panel in the main column,
 * and a profile without the plugin renders neither.
 */
import { describe, expect } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import { createClientTest, webApp } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'
import type { TeamRole } from '../src/client/index.ts'

const SELF = '@deepseek-ai/dsh-client-ui-settings-team-roles'
/** The whole roster's first boot pays the cold module transform of every plugin package. */
const COLD_BOOT_TIMEOUT_MS = 60_000

const withTeamRoles = createClientTest({ roster: webApp }, { mount: true })
const withoutTeamRoles = createClientTest({ roster: webApp.without([SELF]) }, { mount: true })

/** Two roles as the Host reports them. */
const ROLES: TeamRole[] = [
  {
    id: 'developer' as TeamRole['id'], revision: 1, name: 'Developer', description: 'Implements the change',
    instructions: 'Build it', capabilities: { filesystem: 'readwrite', bash: true, web: true, skills: true },
    presetId: 'role-developer',
  },
  {
    id: 'tester' as TeamRole['id'], revision: 1, name: 'Tester', description: 'Checks the change',
    instructions: 'Test it', capabilities: { filesystem: 'read', bash: false, web: true, skills: true },
    presetId: 'role-tester',
  },
]

describe('team-roles sidebar entry', () => {
  withTeamRoles('renders between More and the workspace section and opens the role panel', async ({ remote, start }) => {
    remote.teamRoles.list.mockResolvedValue(ok(ROLES))
    const client = await start()
    const container = client.container!
    const navigation = within(container).getByRole('navigation', { name: 'Global panels' })
    const fixed = within(container).getByRole('navigation', { name: 'Fixed panels' })
    const row = within(fixed).getByRole('button', { name: 'Team roles' })
    const more = within(navigation).getByRole('button', { name: 'More' })
    // 工作区 is the workspace browser's own section header; the fixed region sits
    // between the panel list (More included) and that section.
    const workspaceHeader = within(container).getByText('Workspaces')
    expect(within(navigation).queryByRole('button', { name: 'Team roles' })).toBeNull()
    // Another package shares the fixed region; this row is one entry in it.
    expect(within(fixed).getAllByRole('button')).toEqual(expect.arrayContaining([row]))
    expect(more.compareDocumentPosition(fixed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(row.compareDocumentPosition(workspaceHeader) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(row)
    await client.flush()
    expect(container.querySelector('[data-team-roles-page]')).toBeTruthy()
    expect(within(container).getByRole('heading', { name: 'Team roles' })).toBeTruthy()
    for (const role of ROLES) expect(within(container).getByRole('heading', { name: role.name })).toBeTruthy()
    // The role names on the cards come from the Host read; other roster rows read the same list.
    expect(remote.teamRoles.list).toHaveBeenCalled()
  }, COLD_BOOT_TIMEOUT_MS)

  withoutTeamRoles('renders neither the row nor the panel without the plugin', async ({ start }) => {
    const client = await start()
    const container = client.container!
    const navigation = within(container).getByRole('navigation', { name: 'Global panels' })
    const labels = within(navigation).getAllByRole('button').map(row => row.getAttribute('aria-label'))
    expect(labels).not.toContain('Team roles')
    expect(within(navigation).getByRole('button', { name: 'More' })).toBeTruthy()
    // This plugin renders no row; another package may still own the fixed region.
    const fixed = within(container).queryByRole('navigation', { name: 'Fixed panels' })
    expect(fixed === null || within(fixed).queryByRole('button', { name: 'Team roles' }) === null).toBe(true)
    expect(container.querySelector('[data-team-roles-page]')).toBeNull()
  }, COLD_BOOT_TIMEOUT_MS)
})
