// @vitest-environment jsdom
/** The Agent Team workspace page: teams, the member roster, Agent Flows, and team norms. */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { TeamWorkspacePage, type TeamWorkspacePageProps } from '../src/client/TeamWorkspacePage.tsx'
import type {
  TeamFlowRecord, TeamMemberRecord, TeamWorkspaceInjected, TeamWorkspaceRecord, TeamWorkspaceState,
} from '../src/client/team-workspace-controller.ts'
import { zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const t = makeTranslate(zh) as TeamWorkspacePageProps['t']

/** One functional member. */
function member(overrides: Partial<TeamMemberRecord> = {}): TeamMemberRecord {
  return {
    id: 'm1' as TeamMemberRecord['id'],
    revision: 1,
    name: '研发工程师',
    kind: 'role',
    summary: '实现变更',
    roleId: 'developer',
    mentor: null,
    model: null,
    skills: [],
    writeAccess: true,
    ...overrides,
  }
}

/** One recorded run of a flow. */
function flowRun(overrides: Partial<TeamWorkspaceRecord['runs'][number]> = {}): TeamWorkspaceRecord['runs'][number] {
  return {
    id: 'r1' as TeamWorkspaceRecord['runs'][number]['id'],
    flowId: 'f1' as TeamWorkspaceRecord['runs'][number]['flowId'],
    flowName: '每周发布',
    status: 'running',
    startedAt: 1,
    steps: [{
      stepId: 's1',
      memberId: 'm1' as TeamMemberRecord['id'],
      instruction: '运行测试',
      gate: 'confirm',
      status: 'confirm',
      artifacts: [],
    }],
    ...overrides,
  }
}

/** One flow. */
function flow(overrides: Partial<TeamFlowRecord> = {}): TeamFlowRecord {
  return {
    id: 'f1' as TeamFlowRecord['id'],
    revision: 1,
    name: '每周发布',
    description: '验证后写更新日志',
    trigger: { kind: 'manual' },
    steps: [],
    ...overrides,
  }
}

/** One workspace, with a team assistant and the given members and flows. */
function workspace(overrides: Partial<TeamWorkspaceRecord> = {}): TeamWorkspaceRecord {
  return {
    id: 'w1' as TeamWorkspaceRecord['id'],
    revision: 1,
    name: '发布小组',
    goal: '每周发布',
    norms: '',
    assistant: member({
      id: 'assistant' as TeamMemberRecord['id'],
      name: '小助',
      kind: 'assistant',
      summary: '统筹分工',
      roleId: 'requirements',
      writeAccess: false,
    }),
    members: [member()],
    flows: [flow()],
    runs: [],
    ...overrides,
  }
}

/** Render the page over one workspace list and return the mocked actions. */
function renderPage(state: Partial<TeamWorkspaceState> = {}) {
  const store: SnapshotStore<TeamWorkspaceState> = createSnapshotStore<TeamWorkspaceState>({
    status: 'ready',
    workspaces: [{ workspace: workspace(), updatedAt: 1 }],
    selectedId: 'w1',
    saving: false,
    ...state,
  })
  const actions = {
    reload: vi.fn<TeamWorkspaceInjected['reload']>(() => Promise.resolve()),
    selectWorkspace: vi.fn<TeamWorkspaceInjected['selectWorkspace']>(),
    create: vi.fn<TeamWorkspaceInjected['create']>(() => Promise.resolve('saved' as const)),
    saveWorkspace: vi.fn<TeamWorkspaceInjected['saveWorkspace']>(() => Promise.resolve('saved' as const)),
    addMember: vi.fn<TeamWorkspaceInjected['addMember']>(() => Promise.resolve('saved' as const)),
    updateMember: vi.fn<TeamWorkspaceInjected['updateMember']>(() => Promise.resolve('saved' as const)),
    removeMember: vi.fn<TeamWorkspaceInjected['removeMember']>(() => Promise.resolve('saved' as const)),
    addFlow: vi.fn<TeamWorkspaceInjected['addFlow']>(() => Promise.resolve('saved' as const)),
    updateFlow: vi.fn<TeamWorkspaceInjected['updateFlow']>(() => Promise.resolve('saved' as const)),
    removeFlow: vi.fn<TeamWorkspaceInjected['removeFlow']>(() => Promise.resolve('saved' as const)),
    startFlowRun: vi.fn<TeamWorkspaceInjected['startFlowRun']>(() => Promise.resolve('saved' as const)),
    advanceFlowRun: vi.fn<TeamWorkspaceInjected['advanceFlowRun']>(() => Promise.resolve('saved' as const)),
    cancelFlowRun: vi.fn<TeamWorkspaceInjected['cancelFlowRun']>(() => Promise.resolve('saved' as const)),
    listFlowRuns: vi.fn<TeamWorkspaceInjected['listFlowRuns']>(() => Promise.resolve([])),
    syncFlowSchedule: vi.fn<TeamWorkspaceInjected['syncFlowSchedule']>(() => Promise.resolve('saved' as const)),
    linkAssistantSession: vi.fn<TeamWorkspaceInjected['linkAssistantSession']>(() => Promise.resolve('saved' as const)),
    openAssistantConversation: vi.fn<TeamWorkspaceInjected['openAssistantConversation']>(() => Promise.resolve('saved' as const)),
    openChat: vi.fn<TeamWorkspaceInjected['openChat']>(),
  }
  const injected: TeamWorkspaceInjected = {
    hooks: { teamWorkspace: store },
    reload: () => actions.reload(),
    selectWorkspace: (id) => { actions.selectWorkspace(id) },
    create: (name, goal) => actions.create(name, goal),
    saveWorkspace: draft => actions.saveWorkspace(draft),
    addMember: (name, summary, roleId) => actions.addMember(name, summary, roleId),
    updateMember: (id, draft) => actions.updateMember(id, draft),
    removeMember: id => actions.removeMember(id),
    addFlow: (name, description) => actions.addFlow(name, description),
    updateFlow: (id, draft) => actions.updateFlow(id, draft),
    removeFlow: id => actions.removeFlow(id),
    startFlowRun: flowId => actions.startFlowRun(flowId),
    advanceFlowRun: (runId, stepId, status, detail, artifacts) => actions.advanceFlowRun(runId, stepId, status, detail, artifacts),
    cancelFlowRun: runId => actions.cancelFlowRun(runId),
    listFlowRuns: () => actions.listFlowRuns(),
    syncFlowSchedule: flowId => actions.syncFlowSchedule(flowId),
    linkAssistantSession: sessionId => actions.linkAssistantSession(sessionId),
    openAssistantConversation: (workspaceId, linked) => actions.openAssistantConversation(workspaceId, linked),
    openChat: () => { actions.openChat() },
  }
  const props = {
    t,
    ...injected,
    useTeamWorkspace: bindSnapshotSelector(store),
  } as TeamWorkspacePageProps
  render(<TeamWorkspacePage {...props} />)
  return { actions, store }
}

describe('TeamWorkspacePage', () => {
  it('reads the workspace list on mount and shows the stored team', () => {
    const { actions } = renderPage()
    expect(actions.reload).toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: '发布小组' })).toBeTruthy()
    expect(screen.getByText('每周发布')).toBeTruthy()
  })

  it('shows progress and a retryable failure instead of the team', () => {
    renderPage({ status: 'loading', workspaces: [], selectedId: null })
    expect(screen.getByText(zh.loading)).toBeTruthy()
    cleanup()
    const { actions } = renderPage({ status: 'error', workspaces: [], selectedId: null, error: 'offline' })
    expect(screen.getByRole('alert').textContent).toContain(zh.loadFailed.replace('{message}', 'offline'))
    fireEvent.click(screen.getByRole('button', { name: zh.reload }))
    expect(actions.reload).toHaveBeenCalled()
  })

  it('creates the first team from the empty state', async () => {
    const { actions } = renderPage({ workspaces: [], selectedId: null })
    fireEvent.change(screen.getByLabelText(zh.createName), { target: { value: '新小组' } })
    fireEvent.change(screen.getByLabelText(zh.createGoal), { target: { value: '新目标' } })
    fireEvent.click(screen.getByRole('button', { name: zh.createSubmit }))
    expect(actions.create).toHaveBeenCalledWith('新小组', '新目标')
  })

  it('lists the team assistant and the functional members with the member badges', () => {
    renderPage()
    const cards = document.querySelectorAll('[data-team-member-card]')
    expect(cards).toHaveLength(2)
    const assistant = cards[0] as HTMLElement
    expect(assistant.getAttribute('data-team-member-card')).toBe('assistant')
    expect(within(assistant).getByText(zh.assistantBadge)).toBeTruthy()
    const developer = cards[1] as HTMLElement
    expect(developer.getAttribute('data-team-member-card')).toBe('m1')
    expect(within(developer).getByText(zh.memberBadge)).toBeTruthy()
  })

  it('adds a functional member from the roster form', () => {
    const { actions } = renderPage()
    fireEvent.change(screen.getByLabelText(zh.addMemberName), { target: { value: '测试工程师' } })
    fireEvent.change(screen.getByLabelText(zh.addMemberSummary), { target: { value: '验证改动' } })
    fireEvent.change(screen.getByLabelText(zh.addMemberRole), { target: { value: 'tester' } })
    fireEvent.click(screen.getByRole('button', { name: zh.addMemberSubmit }))
    expect(actions.addMember).toHaveBeenCalledWith('测试工程师', '验证改动', 'tester')
  })

  it('edits one member through its profile drawer', () => {
    const { actions } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: `${zh.openMember}: 研发工程师` }))
    const dock = document.querySelector('[data-team-member-dock]') as HTMLElement
    fireEvent.change(within(dock).getByLabelText(zh.memberMentor), { target: { value: '林威' } })
    fireEvent.change(within(dock).getByLabelText(zh.memberModel), { target: { value: 'deepseek-chat' } })
    fireEvent.click(within(dock).getByRole('button', { name: zh.memberSave }))
    expect(actions.updateMember).toHaveBeenCalledOnce()
    expect(actions.updateMember).toHaveBeenCalledWith('m1', expect.objectContaining({
      mentor: '林威', model: 'deepseek-chat',
    }))
  })

  it('keeps the team assistant in place when opened', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: `${zh.openMember}: 小助` }))
    const dock = document.querySelector('[data-team-member-dock]') as HTMLElement
    expect(within(dock).getByText(zh.memberRemoveAssistant)).toBeTruthy()
    expect(within(dock).queryByRole('button', { name: zh.memberRemove })).toBeNull()
  })

  it('switches tabs and edits the team norms', () => {
    const { actions } = renderPage()
    fireEvent.click(screen.getByRole('tab', { name: zh.navNorms }))
    fireEvent.change(screen.getByLabelText(zh.normsTitle), { target: { value: '合入前必须验证' } })
    fireEvent.click(screen.getByRole('button', { name: zh.normsSave }))
    expect(actions.saveWorkspace).toHaveBeenCalledWith({ norms: '合入前必须验证' })
  })

  it('edits one Agent Flow step and its human check gate', async () => {
    const { actions } = renderPage()
    fireEvent.click(screen.getByRole('tab', { name: zh.navFlows }))
    expect((document.querySelector('[data-team-flow-card]') as HTMLElement).textContent).toContain('每周发布')
    fireEvent.click(document.querySelector('[data-team-flow-edit]') as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: zh.addStep }))
    fireEvent.click(document.querySelector('[data-team-flow-save]') as HTMLElement)
    expect(actions.updateFlow).toHaveBeenCalledWith('f1', expect.objectContaining({
      steps: [expect.objectContaining({ memberId: 'assistant', gate: 'none' })],
    }))
  })

  it('shows the flow trigger and gate states in the card', () => {
    renderPage({
      workspaces: [{
        workspace: workspace({
          flows: [flow({
            trigger: { kind: 'schedule', cron: '0 9 * * 1', timeZone: 'UTC' },
            steps: [{ id: 's1', memberId: 'm1' as TeamMemberRecord['id'], instruction: '运行测试', gate: 'confirm' }],
          })],
        }),
        updatedAt: 1,
      }],
    })
    fireEvent.click(screen.getByRole('tab', { name: zh.navFlows }))
    expect(screen.getByText(`${zh.flowTriggerSchedule} · 0 9 * * 1`)).toBeTruthy()
    expect(screen.getByText('运行测试')).toBeTruthy()
    expect(screen.getByText(zh.stepGateConfirm)).toBeTruthy()
  })

  it('syncs the Host schedule after saving a flow whose trigger is a schedule', async () => {
    const { actions } = renderPage()
    fireEvent.click(screen.getByRole('tab', { name: zh.navFlows }))
    fireEvent.click(document.querySelector('[data-team-flow-edit]') as HTMLElement)
    const editor = document.querySelector('[data-team-flow-editor]') as HTMLElement
    fireEvent.change(within(editor).getAllByRole('combobox')[0] as HTMLElement, { target: { value: 'schedule' } })
    fireEvent.click(document.querySelector('[data-team-flow-save]') as HTMLElement)
    await expect.poll(() => actions.syncFlowSchedule.mock.calls.length).toBe(1)
    expect(actions.syncFlowSchedule).toHaveBeenCalledWith('f1')
  })

  it('shows a step artifact and records one when marking the step complete', () => {
    const { actions } = renderPage({
      workspaces: [{
        workspace: workspace({
          runs: [flowRun({
            steps: [{
              stepId: 's1', memberId: 'm1' as TeamMemberRecord['id'], instruction: '运行测试',
              gate: 'none', status: 'running', artifacts: ['reports/tests.md'],
            }],
          })],
        }),
        updatedAt: 1,
      }],
    })
    fireEvent.click(screen.getByRole('tab', { name: zh.navFlows }))
    const run = document.querySelector('[data-team-flow-run-record]') as HTMLElement
    expect(run.textContent).toContain('reports/tests.md')
    const input = document.querySelector('[data-run-artifact-input="s1"]') as HTMLInputElement
    expect(input).toBeTruthy()
    fireEvent.change(input, { target: { value: 'reports/notes.md, docs/guide.md' } })
    expect(input.value).toBe('reports/notes.md, docs/guide.md')
    fireEvent.click(within(run).getByRole('button', { name: zh.flowRunStepCompleteAction }))
    expect(actions.advanceFlowRun).toHaveBeenCalledWith('r1', 's1', 'completed', undefined, ['reports/notes.md', 'docs/guide.md'])
  })

  it('opens the team assistant conversation and shows its link state', () => {
    const { actions } = renderPage()
    fireEvent.click(document.querySelector('[data-team-assistant-open]') as HTMLElement)
    expect(actions.openAssistantConversation).toHaveBeenCalledWith('w1', null)
    cleanup()
    const linked = renderPage({
      workspaces: [{
        workspace: workspace({ assistantSessionId: 'session-abc' }),
        updatedAt: 1,
      }],
    })
    expect(screen.getByText(zh.assistantTitleLink)).toBeTruthy()
    fireEvent.click(document.querySelector('[data-team-assistant-open]') as HTMLElement)
    expect(linked.actions.openAssistantConversation).toHaveBeenCalledWith('w1', 'session-abc')
  })

  it('starts a flow run from the flow card', () => {
    const { actions } = renderPage({
      workspaces: [{
        workspace: workspace({
          flows: [flow({
            steps: [{ id: 's1', memberId: 'm1' as TeamMemberRecord['id'], instruction: '运行测试', gate: 'none' }],
          })],
        }),
        updatedAt: 1,
      }],
    })
    fireEvent.click(screen.getByRole('tab', { name: zh.navFlows }))
    fireEvent.click(document.querySelector('[data-team-flow-run]') as HTMLElement)
    expect(actions.startFlowRun).toHaveBeenCalledWith('f1')
  })

  it('shows a run and lets the reader confirm or cancel a step', () => {
    const { actions } = renderPage({
      workspaces: [{
        workspace: workspace({ runs: [flowRun()] }),
        updatedAt: 1,
      }],
    })
    fireEvent.click(screen.getByRole('tab', { name: zh.navFlows }))
    const run = document.querySelector('[data-team-flow-run-record]') as HTMLElement
    expect(run.textContent).toContain(zh.flowRunStatusRunning)
    expect(run.textContent).toContain(zh.flowRunStepConfirm)
    fireEvent.click(within(run).getByRole('button', { name: zh.flowRunStepConfirmAction }))
    expect(actions.advanceFlowRun).toHaveBeenCalledWith('r1', 's1', 'running', undefined, [])
    fireEvent.click(within(run).getByRole('button', { name: zh.flowRunCancel }))
    expect(actions.cancelFlowRun).toHaveBeenCalledWith('r1')
  })

  it('lists recorded runs on the tasks tab beside the Session board pointer', () => {
    renderPage({
      workspaces: [{
        workspace: workspace({
          runs: [flowRun({ id: 'r9' as TeamWorkspaceRecord['runs'][number]['id'], status: 'completed' })],
        }),
        updatedAt: 1,
      }],
    })
    fireEvent.click(screen.getByRole('tab', { name: zh.navTasks }))
    const row = document.querySelector('[data-team-task-run]') as HTMLElement
    expect(row).toBeTruthy()
    expect(row.textContent).toContain('每周发布')
    expect(row.textContent).toContain(zh.flowRunStatusCompleted)
    expect(row.textContent).toContain('0/1')
    expect(screen.getByText(zh.tasksHint)).toBeTruthy()
  })

  it('reports a stale write where the edit happened', async () => {
    const { actions } = renderPage()
    actions.addMember.mockResolvedValueOnce('stale')
    fireEvent.change(screen.getByLabelText(zh.addMemberName), { target: { value: '测试工程师' } })
    fireEvent.click(screen.getByRole('button', { name: zh.addMemberSubmit }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain(zh.memberStale)
  })

  it('returns to the conversation from the sidebar', () => {
    const { actions } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: zh.tasksOpenChat }))
    expect(actions.openChat).toHaveBeenCalled()
  })
})
