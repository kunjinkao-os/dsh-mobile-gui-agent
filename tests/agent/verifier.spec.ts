import { describe, expect, it } from 'vitest'
import { PhoneObservationId, PhoneDeviceId } from '../../src/core/index.ts'
import type { PhoneObservation, PhoneUIElement } from '../../src/core/index.ts'
import { verifyPhoneAction } from '../../src/agent/index.ts'

const toggle: PhoneUIElement = {
  id: 1,
  className: 'android.widget.Switch',
  text: 'Wi-Fi',
  clickable: true,
  longClickable: false,
  scrollable: false,
  editable: false,
  focusable: true,
  focused: false,
  enabled: true,
  selected: false,
  checked: false,
  password: false,
  bounds: [800, 100, 1000, 200],
  fingerprint: 'wifi-toggle',
}

function observation(overrides: Partial<PhoneObservation> = {}): PhoneObservation {
  return {
    id: PhoneObservationId('observation'),
    deviceId: PhoneDeviceId('fake'),
    timestamp: 1,
    width: 1080,
    height: 2400,
    orientation: 'portrait',
    screenshotDigest: 'image',
    screenshotSignature: 'screen-a',
    foregroundPackage: 'com.android.settings',
    activity: 'com.android.settings/.Settings',
    elements: [toggle],
    uiSignature: 'ui-a',
    hierarchyTruncated: false,
    ...overrides,
  }
}

describe('verifyPhoneAction', () => {
  it('verifies a switch from its semantic checked transition', () => {
    const afterToggle = { ...toggle, checked: true }
    const result = verifyPhoneAction(
      observation(),
      { type: 'tap_element', observationId: PhoneObservationId('observation'), elementId: 1 },
      observation({ elements: [afterToggle], uiSignature: 'ui-b', screenshotSignature: 'screen-b' }),
      toggle,
    )
    expect(result).toMatchObject({ success: true, changed: true })
    expect(result.evidence).toContain('target checked changed from false to true')
  })

  it('does not assume an unchanged tap succeeded', () => {
    expect(verifyPhoneAction(observation(), { type: 'tap', x: 10, y: 10 }, observation()))
      .toMatchObject({ success: false, changed: false })
  })

  it('verifies open_app against the actual foreground package', () => {
    expect(verifyPhoneAction(
      observation(),
      { type: 'open_app', packageName: 'com.android.chrome' },
      observation({ foregroundPackage: 'com.android.chrome', activity: 'com.android.chrome/.Main', uiSignature: 'chrome' }),
    )).toMatchObject({ success: true })
  })
})
