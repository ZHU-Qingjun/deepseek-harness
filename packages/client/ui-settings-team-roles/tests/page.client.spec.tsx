// @vitest-environment jsdom
/** The team-roles panel as its sidebar entry renders it: one card per role, each with its own write path. */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { TeamRolesPage, type TeamRolesPageProps } from '../src/client/TeamRolesPage.tsx'
import type { TeamRole, TeamRolesInjected, TeamRolesState } from '../src/client/team-roles-controller.ts'
import { zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const t = makeTranslate(zh) as TeamRolesPageProps['t']

function role(overrides: Partial<TeamRole> = {}): TeamRole {
  return {
    id: 'developer' as TeamRole['id'],
    revision: 1,
    name: '开发',
    description: '实现变更',
    instructions: '按验收标准实现',
    capabilities: { filesystem: 'read', bash: false, web: false, skills: true },
    presetId: 'role-developer',
    ...overrides,
  }
}

/** Every role the four built-in ids seed. */
function fourRoles(): TeamRole[] {
  return [
    role({ id: 'requirements' as TeamRole['id'], name: '需求', presetId: 'role-requirements' }),
    role({ id: 'designer' as TeamRole['id'], name: '设计', presetId: 'role-designer' }),
    role(),
    role({ id: 'tester' as TeamRole['id'], name: '测试', presetId: 'role-tester' }),
  ]
}

function renderPage(state: Partial<TeamRolesState> = {}) {
  const store: SnapshotStore<TeamRolesState> = createSnapshotStore<TeamRolesState>({
    status: 'ready',
    roles: fourRoles(),
    ...state,
  })
  const actions = {
    reload: vi.fn<TeamRolesInjected['reload']>(() => Promise.resolve()),
    save: vi.fn<TeamRolesInjected['save']>(() => Promise.resolve('saved' as const)),
    reset: vi.fn<TeamRolesInjected['reset']>(() => Promise.resolve('saved' as const)),
    retryMount: vi.fn<TeamRolesInjected['retryMount']>(() => Promise.resolve()),
  }
  // The page sees plain face functions; the tests assert on the mocks that back them.
  const injected: TeamRolesInjected = {
    hooks: { teamRoles: store },
    reload: () => actions.reload(),
    save: (role, draft, confirmed) => actions.save(role, draft, confirmed),
    reset: (role, confirmed) => actions.reset(role, confirmed),
    retryMount: role => actions.retryMount(role),
  }
  const props = {
    t,
    ...injected,
    useTeamRoles: bindSnapshotSelector(store),
  } as TeamRolesPageProps
  render(<TeamRolesPage {...props} />)
  return { actions, store }
}

function card(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name })
  return heading.closest('section') as HTMLElement
}

describe('TeamRolesPage', () => {
  it('reads the roles on mount and states what the panel edits', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: zh.title })).toBeTruthy()
    expect(screen.getByText(zh.description)).toBeTruthy()
    expect(document.querySelector('[data-team-roles-page]')).toBeTruthy()
  })

  it('renders a card per role with its capability tags and the note about running members', () => {
    renderPage()
    expect(document.querySelector('[data-team-roles-note]')?.textContent).toBe(zh.note)
    for (const name of ['需求', '设计', '开发', '测试']) expect(card(name)).toBeTruthy()
    const developer = card('开发')
    expect(within(developer).getByText(zh.builtin)).toBeTruthy()
    expect(within(developer).getByText(zh['fs.read'])).toBeTruthy()
    expect(within(developer).getByText(zh['capability.skills'])).toBeTruthy()
    expect(within(developer).queryByText(zh['capability.bash'])).toBeNull()
  })

  it('shows read progress and a retryable failure instead of cards', () => {
    renderPage({ status: 'loading', roles: [] })
    expect(screen.getByText(zh.loading)).toBeTruthy()
    cleanup()
    const { actions } = renderPage({ status: 'error', roles: [], error: 'offline' })
    expect(screen.getByRole('alert').textContent).toContain(zh.loadFailed.replace('{message}', 'offline'))
    fireEvent.click(screen.getByRole('button', { name: zh.reload }))
    expect(actions.reload).toHaveBeenCalled()
  })

  it('saves an edit without a confirmation while it grants no dangerous capability', async () => {
    const { actions } = renderPage()
    const developer = card('开发')
    fireEvent.click(within(developer).getByRole('button', { name: zh.edit }))
    fireEvent.change(within(developer).getByLabelText(zh['field.name']), { target: { value: '开发工程师' } })
    fireEvent.click(within(developer).getByRole('button', { name: zh.save }))
    expect(actions.save).toHaveBeenCalledOnce()
    const [, draft] = actions.save.mock.calls[0]!
    expect(draft.name).toBe('开发工程师')
    expect(draft.capabilities).toMatchObject({ filesystem: 'read', bash: false, web: false, skills: true })
  })

  it('confirms a newly granted dangerous capability before saving it', async () => {
    const { actions } = renderPage()
    const developer = card('开发')
    fireEvent.click(within(developer).getByRole('button', { name: zh.edit }))
    fireEvent.click(within(developer).getByRole('switch', { name: zh['field.bash'] }))
    fireEvent.click(within(developer).getByRole('switch', { name: zh['field.web'] }))
    fireEvent.click(within(developer).getByRole('button', { name: zh.save }))
    expect(actions.save).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: zh['risk.title'] })
    const body = dialog.textContent ?? ''
    expect(body).toContain(zh['risk.capability.bash'])
    expect(body).toContain(zh['risk.capability.web'])
    fireEvent.click(within(dialog).getByRole('button', { name: zh['risk.confirm'] }))
    expect(actions.save).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(within(dialog).getByRole('button', { name: zh['risk.confirm'] }))
    expect(actions.save).toHaveBeenCalledOnce()
    expect(actions.save.mock.calls[0]![1].capabilities).toMatchObject({ bash: true, web: true })
    // The confirmed list travels with the edit so the Host can match it exactly.
    expect(actions.save.mock.calls[0]![2]).toEqual(['bash', 'web'])
  })

  it('asks the person to confirm the capabilities a Host refusal names', async () => {
    const { actions } = renderPage()
    actions.save.mockResolvedValueOnce({ next: 'confirm', added: ['readwrite', 'web'] })
    const developer = card('开发')
    fireEvent.click(within(developer).getByRole('button', { name: zh.edit }))
    fireEvent.click(within(developer).getByRole('button', { name: zh.save }))
    await vi.waitFor(() => { expect(screen.getByRole('dialog', { name: zh['risk.title'] })).toBeTruthy() })
    const dialog = screen.getByRole('dialog', { name: zh['risk.title'] })
    expect(dialog.textContent).toContain(zh['risk.capability.readwrite'])
    // The first submit carried no confirmation list; the confirmed one names exactly what the Host added.
    expect(actions.save.mock.calls[0]![2]).toBeUndefined()
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(within(dialog).getByRole('button', { name: zh['risk.confirm'] }))
    expect(actions.save).toHaveBeenCalledTimes(2)
    expect(actions.save.mock.calls[1]![2]).toEqual(['readwrite', 'web'])
  })

  it('cancels the dangerous confirmation without saving', () => {
    const { actions } = renderPage()
    const developer = card('开发')
    fireEvent.click(within(developer).getByRole('button', { name: zh.edit }))
    fireEvent.click(within(developer).getByRole('switch', { name: zh['field.bash'] }))
    fireEvent.click(within(developer).getByRole('button', { name: zh.save }))
    // The dialog offers both a header close and a footer cancel, each cancelling the grant.
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: zh.cancel })[0]!)
    expect(actions.save).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('restores a built-in role behind its confirmation', () => {
    const { actions } = renderPage()
    const developer = card('开发')
    fireEvent.click(within(developer).getByRole('button', { name: zh.restore }))
    const dialog = screen.getByRole('dialog', { name: zh.restoreTitle })
    expect(dialog.textContent).toContain(zh.restoreBody.replace('{name}', '开发'))
    fireEvent.click(within(dialog).getByRole('button', { name: zh.restoreConfirm }))
    expect(actions.reset).toHaveBeenCalledOnce()
    expect(actions.reset.mock.calls[0]![1]).toBeUndefined()
  })

  it('confirms the capabilities a restoring write would grant before resubmitting it', async () => {
    const { actions } = renderPage()
    actions.reset.mockResolvedValueOnce({ next: 'confirm', added: ['readwrite', 'bash', 'web'] })
    const developer = card('开发')
    fireEvent.click(within(developer).getByRole('button', { name: zh.restore }))
    fireEvent.click(within(screen.getByRole('dialog', { name: zh.restoreTitle })).getByRole('button', { name: zh.restoreConfirm }))
    const dialog = await vi.waitFor(() => screen.getByRole('dialog', { name: zh['risk.title'] }))
    expect(dialog.textContent).toContain(zh['risk.capability.readwrite'])
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(within(dialog).getByRole('button', { name: zh['risk.confirm'] }))
    expect(actions.reset).toHaveBeenCalledTimes(2)
    expect(actions.reset.mock.calls[1]![1]).toEqual(['readwrite', 'bash', 'web'])
  })

  it('reports a broken preset, offers a mount retry, and asks for a reload on a stale revision', () => {
    const { actions } = renderPage({ roles: [role({ broken: 'missing persona' })], stale: 'developer' })
    const developer = card('开发')
    expect(within(developer).getByText(zh.brokenBadge)).toBeTruthy()
    expect(developer.querySelector('[data-team-role-broken]')?.textContent).toBe(
      zh.broken.replace('{message}', 'missing persona'),
    )
    expect(developer.querySelector('[data-team-role-stale]')?.textContent).toBe(zh.stale)
    fireEvent.click(within(developer).getByRole('button', { name: zh.retryMount }))
    expect(actions.retryMount).toHaveBeenCalledOnce()
    fireEvent.click(within(developer).getByRole('button', { name: zh.reload }))
    expect(actions.reload).toHaveBeenCalled()
    // A stale card refuses to start an edit that would submit the revision the page no longer holds.
    expect(within(developer).getByRole('button', { name: zh.edit }).hasAttribute('disabled')).toBe(true)
  })

  it('leaves the form open when the Host reports the write failed', async () => {
    const { actions } = renderPage({ failure: { role: 'developer', message: 'disk full' } })
    expect(card('开发').querySelector('[data-team-role-failure]')?.textContent).toBe(
      zh.writeFailed.replace('{message}', 'disk full'),
    )
    fireEvent.click(within(card('开发')).getByRole('button', { name: zh.edit }))
    expect(within(card('开发')).getByLabelText(zh['field.instructions'])).toBeTruthy()
    expect(actions.save).not.toHaveBeenCalled()
  })
})
