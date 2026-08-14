/** Android dumpsys foreground, keyboard, and lock-state parsing. */

/** Foreground application identity parsed from window or activity diagnostics. */
export interface ForegroundState {
  /** Foreground package. */
  readonly packageName?: string
  /** Foreground activity component. */
  readonly activity?: string
}

/**
 * Parse the first focused package/activity component from Android diagnostics.
 * @param output - `dumpsys window` or activity output.
 * @returns Foreground identity, possibly empty when Android omits it.
 */
export function parseForegroundState(output: string): ForegroundState {
  const match = /(?:mCurrentFocus|mFocusedApp|topResumedActivity)[^\n]*?\s([A-Za-z0-9._]+)\/([A-Za-z0-9.$_]+)/u.exec(output)
    ?? /ActivityRecord\{[^\n]*?\s([A-Za-z0-9._]+)\/([A-Za-z0-9.$_]+)/u.exec(output)
  if (match === null) return {}
  const packageName = match[1]
  const activityName = match[2]
  if (packageName === undefined || activityName === undefined) return {}
  return { packageName, activity: `${packageName}/${activityName}` }
}

/**
 * Parse software-keyboard visibility from input-method diagnostics.
 * @param output - `dumpsys input_method` output.
 * @returns Visibility when a supported fact is present.
 */
export function parseKeyboardVisible(output: string): boolean | undefined {
  if (/mInputShown=true|mIsInputViewShown=true/u.test(output)) return true
  if (/mInputShown=false|mIsInputViewShown=false/u.test(output)) return false
  return undefined
}

/**
 * Parse lock-screen state from window policy diagnostics.
 * @param output - `dumpsys window policy` output.
 * @returns Lock state when a supported fact is present.
 */
export function parseLocked(output: string): boolean | undefined {
  if (/isStatusBarKeyguard=true|mShowingLockscreen=true|showing=true/u.test(output)) return true
  if (/isStatusBarKeyguard=false|mShowingLockscreen=false/u.test(output)) return false
  return undefined
}
