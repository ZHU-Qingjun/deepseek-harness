// @vitest-environment jsdom
/** Whole-client boot over the web-app roster: the CueFlow panel registers its launcher and main entry. */
import { afterEach, expect, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import { createClientTest, webApp } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'

const test = createClientTest({ roster: webApp })

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('the CueFlow launcher and main panel register in the assembled web client', async ({ start }) => {
  const client = await start()
  const launcher = client.ctx.slots.entries('sidebar.panellist.fixed').find(entry => entry.options.id === 'cue-flow')
  expect(launcher).toBeDefined()
  const panel = client.ctx.slots.entries('main').find(entry => entry.options.key === 'cue-flow')
  expect(panel).toBeDefined()
}, 60_000)
