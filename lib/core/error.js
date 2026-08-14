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
//# sourceMappingURL=error.js.map