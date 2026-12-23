// @vitest-environment jsdom
/**
 * The CueFlow row inside the assembled web client: it sits in the fixed
 * navigation region, selecting it opens the CueFlow panel in the main column,
 * and a profile without the plugin renders neither.
 */
import { describe, expect } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import { createClientTest, webApp } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'

const SELF = '@deepseek-ai/dsh-client-ui-cue-flow'
const COLD_BOOT_TIMEOUT_MS = 60_000

const withCueFlow = createClientTest({ roster: webApp }, { mount: true })
const withoutCueFlow = createClientTest({ roster: webApp.without([SELF]) }, { mount: true })

describe('CueFlow sidebar entry', () => {
  withCueFlow('renders in the fixed region and opens the CueFlow panel', async ({ start }) => {
    const client = await start()
    const container = client.container!
    const fixed = within(container).getByRole('navigation', { name: 'Fixed panels' })
    const row = within(fixed).getByRole('button', { name: 'CueFlow' })
    fireEvent.click(row)
    await client.flush()
    expect(container.querySelector('[data-cue-flow-page]')).toBeTruthy()
    expect(within(container).getByRole('heading', { name: 'CueFlow' })).toBeTruthy()
  }, COLD_BOOT_TIMEOUT_MS)

  withoutCueFlow('renders neither the row nor the panel without the plugin', async ({ start }) => {
    const client = await start()
    const container = client.container!
    const fixed = within(container).queryByRole('navigation', { name: 'Fixed panels' })
    if (fixed !== null) {
      expect(within(fixed).queryByRole('button', { name: 'CueFlow' })).toBeNull()
    }
    expect(container.querySelector('[data-cue-flow-page]')).toBeNull()
  }, COLD_BOOT_TIMEOUT_MS)
})
