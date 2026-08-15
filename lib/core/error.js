/** Stable Phone capability errors. */
/** Error carrying a stable code while preserving a provider or policy cause. */
export class PhoneError extends Error {
    /** Stable failure category. */
    code;
    /** Underlying failure when one exists. */
    cause;
    /**
     * Construct a Phone failure.
     * @param code - Stable failure category.
     * @param message - Human-readable diagnostic.
     * @param cause - Optional underlying failure.
     */
    constructor(code, message, cause) {
        super(message, { cause });
        this.name = 'PhoneError';
        this.code = code;
        this.cause = cause;
    }
}
/**
 * Convert any AbortSignal reason into a structured Phone error without object stringification.
 * @param signal - Aborted cooperative signal.
 * @param fallback - Contextual message used when the reason is not an Error or string.
 * @returns A stable Phone cancellation error preserving the original cause.
 */
export function phoneAbortError(signal, fallback) {
    const reason = signal.reason;
    if (reason instanceof PhoneError)
        return reason;
    const message = reason instanceof Error && reason.message.trim().length > 0
        ? reason.message
        : typeof reason === 'string' && reason.trim().length > 0
            ? reason
            : `${fallback}${abortKindSuffix(reason)}`;
    return new PhoneError('PHONE_ACTION_TIMEOUT', message, reason);
}
/** Throw a structured cancellation only when the optional signal is aborted. */
export function throwIfPhoneAborted(signal, fallback) {
    if (signal?.aborted === true)
        throw phoneAbortError(signal, fallback);
}
/** Retain a safe short cancellation category such as `{ kind: "user" }`. */
function abortKindSuffix(reason) {
    if (typeof reason !== 'object' || reason === null || !('kind' in reason))
        return '';
    const kind = reason.kind;
    return typeof kind === 'string' && /^[a-z][a-z0-9_-]{0,31}$/iu.test(kind) ? ` (${kind})` : '';
}
//# sourceMappingURL=error.js.map