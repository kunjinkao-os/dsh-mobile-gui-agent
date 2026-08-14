import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { PhoneDeviceId, PhoneObservationId } from '../../src/core/index.ts'
import type { PhoneUIElement } from '../../src/core/index.ts'
import { PhoneActionExecutor, resolveConfig } from '../../src/agent/index.ts'
import type { PhoneApprovalRequest } from '../../src/agent/index.ts'
import { createFakeCapture, FakePhoneDevice } from '../../src/testing/index.ts'
import { describe, expect, it, vi } from 'vitest'

const row: PhoneUIElement = {
  id: 3,
  className: 'android.widget.TextView',
  text: 'Network & internet',
  clickable: true,
  longClickable: false,
  scrollable: false,
  editable: false,
  focusable: true,
  focused: false,
  enabled: true,
  selected: false,
  password: false,
  bounds: [100, 200, 900, 320],
  fingerprint: 'network-row',
}

describe('PhoneActionExecutor', () => {
  it('resolves an element id to its center and verifies the resulting state', async () => {
    const before = createFakeCapture({ state: 'settings', elements: [row] })
    const after = createFakeCapture({ state: 'network', elements: [] })
    const device = new FakePhoneDevice({
      device: { id: PhoneDeviceId('fake-1'), status: 'device' },
      initialScreen: 'settings',
      screens: [
        {
          id: 'settings',
          capture: before,
          transitions: [{ operation: { type: 'tap', x: 500, y: 260 }, to: 'network' }],
        },
        { id: 'network', capture: after, transitions: [] },
      ],
    })
    const executor = new PhoneActionExecutor(new Context(), resolveConfig({ approvalEnabled: false }))
    const result = await executor.execute(
      {} as Agent,
      device,
      before,
      { type: 'tap_element', observationId: PhoneObservationId('visible'), elementId: 3 },
      new AbortController().signal,
    )
    expect(result).toMatchObject({ executed: true, verification: { success: true, changed: true } })
    expect(device.operations).toEqual([{ type: 'tap', x: 500, y: 260 }])
  })

  it('leaves the device ledger empty when the element is absent', async () => {
    const before = createFakeCapture({ state: 'settings', elements: [] })
    const device = new FakePhoneDevice({
      device: { id: PhoneDeviceId('fake-1'), status: 'device' },
      initialScreen: 'settings',
      screens: [{ id: 'settings', capture: before, transitions: [] }],
    })
    const executor = new PhoneActionExecutor(new Context(), resolveConfig({ approvalEnabled: false }))
    const result = await executor.execute(
      {} as Agent,
      device,
      before,
      { type: 'tap_element', observationId: PhoneObservationId('visible'), elementId: 99 },
      new AbortController().signal,
    )
    expect(result).toMatchObject({ executed: false, error: { code: 'PHONE_ELEMENT_NOT_FOUND' } })
    expect(device.operations).toEqual([])
  })

  it('publishes approval metadata before the shared approval request executes the action', async () => {
    const send = { ...row, text: 'Send' }
    const before = createFakeCapture({ state: 'draft', elements: [send] })
    const after = createFakeCapture({ state: 'sent', elements: [] })
    const device = new FakePhoneDevice({
      device: { id: PhoneDeviceId('fake-1'), status: 'device' },
      initialScreen: 'draft',
      screens: [
        {
          id: 'draft',
          capture: before,
          transitions: [{ operation: { type: 'tap', x: 500, y: 260 }, to: 'sent' }],
        },
        { id: 'sent', capture: after, transitions: [] },
      ],
    })
    const ctx = new Context()
    ctx.provide('approval', { request: () => Promise.resolve('allowed-once') } as never)
    const notice = vi.fn<(request: PhoneApprovalRequest) => void>()
    const executor = new PhoneActionExecutor(ctx, resolveConfig({ approvalEnabled: true }))
    const result = await executor.execute(
      {} as Agent,
      device,
      before,
      { type: 'tap_element', observationId: PhoneObservationId('visible'), elementId: 3 },
      new AbortController().signal,
      notice,
    )
    expect(notice).toHaveBeenCalledOnce()
    expect(notice.mock.calls[0]?.[0].reason).toContain('send')
    expect(result.executed).toBe(true)
  })
})
