/** Stable Phone capability errors. */

/** Machine-readable Phone failure categories shared across providers and consumers. */
export type PhoneErrorCode =
  | 'PHONE_ADB_NOT_FOUND'
  | 'PHONE_ADB_FAILED'
  | 'PHONE_DEVICE_NOT_FOUND'
  | 'PHONE_DEVICE_AMBIGUOUS'
  | 'PHONE_DEVICE_OFFLINE'
  | 'PHONE_DEVICE_UNAUTHORIZED'
  | 'PHONE_DEVICE_BUSY'
  | 'PHONE_SCREENSHOT_INVALID'
  | 'PHONE_HIERARCHY_INVALID'
  | 'PHONE_COORDINATE_OUT_OF_BOUNDS'
  | 'PHONE_ELEMENT_NOT_FOUND'
  | 'PHONE_STALE_OBSERVATION'
  | 'PHONE_UNICODE_INPUT_UNSUPPORTED'
  | 'PHONE_PACKAGE_NOT_LAUNCHABLE'
  | 'PHONE_ACTION_REJECTED'
  | 'PHONE_APPROVAL_DENIED'
  | 'PHONE_ACTION_TIMEOUT'
  | 'PHONE_RUN_NOT_FOUND'
  | 'PHONE_RUN_NOT_ACTIVE'
  | 'PHONE_RUN_LIMIT_REACHED'

/** Error carrying a stable code while preserving a provider or policy cause. */
export class PhoneError extends Error {
  /** Stable failure category. */
  readonly code: PhoneErrorCode
  /** Underlying failure when one exists. */
  override readonly cause: unknown

  /**
   * Construct a Phone failure.
   * @param code - Stable failure category.
   * @param message - Human-readable diagnostic.
   * @param cause - Optional underlying failure.
   */
  constructor(code: PhoneErrorCode, message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'PhoneError'
    this.code = code
    this.cause = cause
  }
}
