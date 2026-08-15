/** Compact model text for Phone observations and action outcomes. */

import type { PhoneActionResult, PhoneObservation, PhoneUIElement, PhoneVisionObservation } from '../core/index.ts'

/**
 * Serialize one observation without raw XML or repeated empty attributes.
 * @param task - Current user task.
 * @param observation - JSON-safe current Phone state.
 * @param vision - Optional replaceable visual analysis.
 * @returns Token-optimized model text.
 */
export function serializePhoneObservation(
  task: string,
  observation: PhoneObservation,
  vision?: PhoneVisionObservation,
): string {
  const lines = [
    `Task: ${task}`,
    `Observation: ${observation.id}`,
    `Device: ${observation.deviceId} ${observation.width}x${observation.height} ${observation.orientation}`,
    `Foreground: ${observation.foregroundPackage ?? 'unknown'} ${observation.activity ?? ''}`.trim(),
    `Keyboard: ${observation.keyboardVisible === undefined ? 'unknown' : observation.keyboardVisible ? 'visible' : 'hidden'}; locked: ${observation.locked === undefined ? 'unknown' : String(observation.locked)}`,
    'Interactive UI:',
    ...(observation.elements.length === 0 ? ['[no meaningful UI elements]'] : observation.elements.map(serializeElement)),
  ]
  if (observation.hierarchyTruncated) lines.push('[hierarchy truncated]')
  if (vision !== undefined) {
    lines.push(`Visual analysis: ${vision.summary}`)
    lines.push(...vision.visualElements.map(element => `Visual: ${element}`))
  }
  return lines.join('\n')
}

/**
 * Serialize one verified result beside its fresh observation.
 * @param result - Canonical action result.
 * @param observationText - Already serialized next observation.
 * @returns Compact action and evidence summary.
 */
export function serializePhoneActionResult(result: PhoneActionResult, observationText: string): string {
  const lines = [
    `Action ${result.actionId}: ${result.action.type}`,
    `Executed: ${String(result.executed)}; verified: ${String(result.verification.success)}; changed: ${String(result.verification.changed)}`,
    ...result.verification.evidence.map(evidence => `Evidence: ${evidence}`),
  ]
  if (result.error !== undefined) lines.push(`Error ${result.error.code}: ${result.error.message}`)
  if (result.stability !== undefined) {
    lines.push(result.stability.timedOut
      ? `Settle: deadline reached (non-fatal); samples: ${result.stability.samples}`
      : `Settle: stable; samples: ${result.stability.samples}`)
  }
  if (result.stuck.stuck) lines.push(`Stuck: ${result.stuck.reason}; try ${result.stuck.recovery}`)
  lines.push('', observationText)
  return lines.join('\n')
}

/** Serialize one compact UI row. */
function serializeElement(element: PhoneUIElement): string {
  const shortClass = element.className.slice(element.className.lastIndexOf('.') + 1) || 'Node'
  const label = element.text ?? element.contentDescription ?? element.resourceId
  const flags = [
    element.clickable ? 'clickable' : undefined,
    element.longClickable ? 'long-clickable' : undefined,
    element.scrollable ? 'scrollable' : undefined,
    element.editable ? 'editable' : undefined,
    element.focused ? 'focused' : undefined,
    element.enabled ? undefined : 'disabled',
    element.checked === undefined ? undefined : `checked=${String(element.checked)}`,
    element.selected ? 'selected' : undefined,
  ].filter(value => value !== undefined)
  return `[${element.id}] ${shortClass}${label === undefined ? '' : ` ${JSON.stringify(label)}`}`
    + `${flags.length === 0 ? '' : ` ${flags.join(' ')}`} bounds=(${element.bounds.join(',')})`
}
