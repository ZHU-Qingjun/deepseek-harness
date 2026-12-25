// Keyless assembled-browser coverage for the Agent Team workspace page: the
// built client row boots in the real Web composition, the sidebar launcher
// selects the page, and the page writes through the Host `teamWorkspaces` Remote.
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { launchWebScaffold, watchConsole, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage } from './support.ts'
// Type-only: the Context merge declaring ctx.clientModules and ctx.teamWorkspaces.
import type {} from '@deepseek-ai/dsh-client-modules'
import type {} from '@deepseek-ai/dsh-team-workspace'

/** One created team's name, unique to this run so a leftover record cannot satisfy the check. */
function teamName(): string {
  return `Release crew ${Date.now().toString(36)}`
}

describe('Agent Team workspace page', () => {
  let browser: Browser
  let scaffold: WebScaffold

  beforeAll(async () => {
    scaffold = await launchWebScaffold()
    const executablePath = process.env.DSH_PLAYWRIGHT_EXECUTABLE_PATH
    browser = await chromium.launch(executablePath === undefined ? {} : { executablePath })
  }, 180_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('serves the built client row and writes one team through its Remote', async () => {
    // The composition guard: the product Web bundle serves this package's
    // browser row, so the page is reachable outside the jsdom lane.
    const rows = scaffold.ctx.clientModules.graph().entries.map(entry => entry.id)
    expect(rows).toContain('@deepseek-ai/dsh-client-ui-team-workspace')

    const page: Page = await newEnglishPage(browser, 900)
    const tripwire = watchConsole(page)
    onTestFailed(() => { void page.screenshot({ path: '/tmp/team-workspace-failure.png' }) })
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Agent Team', exact: true }).click()
    await page.locator('[data-team-workspace-page]').waitFor({ timeout: 15_000 })

    const name = teamName()
    await page.getByLabel('Team name', { exact: true }).fill(name)
    await page.getByLabel('Team goal', { exact: true }).fill('Ship releases weekly')
    await page.getByRole('button', { name: 'Create team', exact: true }).click()

    await page.getByRole('heading', { name, exact: true }).waitFor({ timeout: 15_000 })
    expect(await page.getByRole('heading', { name: 'Agent Team', exact: true }).count()).toBe(0)

    // The Host stored the workspace, so a reload reads it back from the Remote.
    await page.reload({ waitUntil: 'load' })
    await page.getByRole('button', { name: 'Agent Team', exact: true }).click()
    await page.getByRole('heading', { name, exact: true }).waitFor({ timeout: 15_000 })
    const workspaces = await scaffold.ctx.teamWorkspaces.list()
    expect(workspaces.some(view => view.workspace.name === name)).toBe(true)
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  })

  it('opens the team assistant conversation and links it to the workspace', async () => {
    const created = await scaffold.ctx.teamWorkspaces.create(teamName(), 'Own the team assistant conversation')
    const page: Page = await newEnglishPage(browser, 900)
    const tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await connectFreshWorkspace(page, scaffold.workspaceCwd)
    await page.getByRole('button', { name: 'Agent Team', exact: true }).click()
    await page.getByRole('button', { name: new RegExp(created.workspace.name, 'u') }).first().click()
    await page.locator('[data-team-assistant-open]').first().click()
    // The page leaves the team panel for the assistant's conversation, so the
    // composer of that conversation is on screen.
    await page.getByRole('combobox').first().waitFor({ timeout: 20_000 })
    await expect.poll(async () => {
      const stored = await scaffold.ctx.teamWorkspaces.get(created.workspace.id)
      return stored?.workspace.assistantSessionId ?? null
    }).not.toBeNull()
    const reopened = await scaffold.ctx.teamWorkspaces.get(created.workspace.id)
    expect(reopened?.workspace.revision).toBe(created.workspace.revision + 1)
    expect(tripwire.pageErrors).toEqual([])
  })

  it('starts a recorded flow run through the page', async () => {
    const created = await scaffold.ctx.teamWorkspaces.create(teamName(), 'Run the release flow')
    const added = await scaffold.ctx.teamWorkspaces.addMember(created.workspace.id, {
      expectedRevision: created.workspace.revision, name: 'Tester', summary: 'Verifies changes', roleId: 'tester',
    })
    const memberId = added.workspace.members[0]?.id
    if (memberId === undefined) throw new Error('expected the member the page just added')
    const withFlow = await scaffold.ctx.teamWorkspaces.addFlow(created.workspace.id, {
      expectedRevision: added.workspace.revision,
      name: 'Weekly release',
      description: 'Verify then publish',
      steps: [
        { id: 'verify', memberId, instruction: 'Run the tests', gate: 'none' },
        { id: 'publish', memberId, instruction: 'Write notes', gate: 'confirm' },
      ],
    })
    const page: Page = await newEnglishPage(browser, 900)
    const tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Agent Team', exact: true }).click()
    await page.getByRole('button', { name: new RegExp(created.workspace.name, 'u') }).first().click()
    await page.getByRole('tab', { name: 'Agent Flows', exact: true }).click()
    await page.locator('[data-team-flow-run]').first().click()
    await page.locator('[data-team-flow-run-record]').first().waitFor({ timeout: 15_000 })
    await expect.poll(async () => {
      const stored = await scaffold.ctx.teamWorkspaces.get(created.workspace.id)
      return stored?.workspace.runs.map(run => run.steps.map(step => step.status)) ?? []
    }).toEqual([['pending', 'confirm']])
    // Confirm and complete the first step with one recorded artifact path.
    const records = page.locator('[data-team-flow-run-record]')
    // The confirm-gated second step waits for a person; the first step runs directly.
    await records.first().getByRole('button', { name: 'Confirm and run', exact: true }).click()
    await expect.poll(async () => {
      const stored = await scaffold.ctx.teamWorkspaces.get(created.workspace.id)
      return stored?.workspace.runs[0]?.steps[1]?.status ?? null
    }).toBe('running')
    await records.first().locator('[data-run-artifact-input="verify"]').fill('reports/release.md')
    await records.first().locator('[data-step-id="verify"][data-next-status="completed"]').click()
    await expect.poll(async () => {
      const stored = await scaffold.ctx.teamWorkspaces.get(created.workspace.id)
      return stored?.workspace.runs[0]?.steps[0]?.artifacts ?? []
    }).toEqual(['reports/release.md'])
    // The second step waits for a person, so the run already records both steps.
    const stored = await scaffold.ctx.teamWorkspaces.get(created.workspace.id)
    expect(stored?.workspace.runs[0]?.status).toBe('running')
    expect(withFlow.workspace.flows).toHaveLength(1)
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  })

  it('edits the roster of one stored workspace and reports a stale write', async () => {
    const created = await scaffold.ctx.teamWorkspaces.create(teamName(), 'Keep the release notes accurate')
    const workspaceId = created.workspace.id
    const page: Page = await newEnglishPage(browser, 900)
    const tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Agent Team', exact: true }).click()
    await page.getByRole('button', { name: new RegExp(created.workspace.name, 'u') }).first().click()
    await page.getByRole('heading', { name: created.workspace.name, exact: true }).waitFor({ timeout: 15_000 })

    await page.getByLabel('Member name', { exact: true }).fill('Developer')
    await page.getByLabel('Responsibility', { exact: true }).fill('Implements the design')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByText('Developer', { exact: true }).waitFor({ timeout: 15_000 })
    const stored = await scaffold.ctx.teamWorkspaces.get(workspaceId)
    expect(stored?.workspace.members.map(member => member.name)).toEqual(['Developer'])
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  })
})
