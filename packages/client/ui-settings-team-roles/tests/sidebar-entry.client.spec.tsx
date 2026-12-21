// @vitest-environment jsdom
/**
 * The team-roles row inside the assembled web client: it holds the last
 * navigation place before More, selecting it renders the role panel in the main
 * column, and a profile without the plugin renders neither.
 */
import { describe, expect } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import { createClientTest, webApp } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'

const SELF = '@deepseek-ai/dsh-client-ui-settings-team-roles'
/** The whole roster's first boot pays the cold module transform of every plugin package. */
const COLD_BOOT_TIMEOUT_MS = 60_000

const withTeamRoles = createClientTest({ roster: webApp }, { mount: true })
const withoutTeamRoles = createClientTest({ roster: webApp.without([SELF]) }, { mount: true })

/** Two roles as the Host reports them. */
const ROLES = [
  {
    id: 'developer', revision: 1, name: 'Developer', description: 'Implements the change',
    instructions: 'Build it', capabilities: { filesystem: 'readwrite', bash: true, web: true, skills: true },
    presetId: 'role-developer',
  },
  {
    id: 'tester', revision: 1, name: 'Tester', description: 'Checks the change',
    instructions: 'Test it', capabilities: { filesystem: 'read', bash: false, web: true, skills: true },
    presetId: 'role-tester',
  },
]

describe('team-roles sidebar entry', () => {
  withTeamRoles('takes the last navigation place before More and opens the role panel', async ({ remote, start }) => {
    remote.teamRoles.list.mockResolvedValue(ok(ROLES))
    const client = await start()
    const container = client.container!
    const navigation = within(container).getByRole('navigation', { name: 'Global panels' })
    const rows = within(navigation).getAllByRole('button')
      .map(row => row.getAttribute('aria-label') ?? '')
      // The unpin action shares the row's id and sits inside its entry.
      .filter(label => !label.startsWith('Unpin '))
    // 工作区 is the workspace browser's own section header, rendered after this
    // navigation rather than as a row of it; the last navigation place is
    // therefore the one immediately before More.
    expect(rows.slice(-2)).toEqual(['Team roles', 'More'])
    const workspaceHeader = within(container).getByText('Workspaces')
    expect(navigation.compareDocumentPosition(workspaceHeader) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(within(navigation).getByRole('button', { name: 'Team roles' }))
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
    expect(container.querySelector('[data-team-roles-page]')).toBeNull()
  }, COLD_BOOT_TIMEOUT_MS)
})
