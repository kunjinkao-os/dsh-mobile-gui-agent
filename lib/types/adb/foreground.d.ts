/** Android dumpsys foreground, keyboard, and lock-state parsing. */
/** Foreground application identity parsed from window or activity diagnostics. */
export interface ForegroundState {
    /** Foreground package. */
    readonly packageName?: string;
    /** Foreground activity component. */
    readonly activity?: string;
}
/**
 * Parse the first focused package/activity component from Android diagnostics.
 * @param output - `dumpsys window` or activity output.
 * @returns Foreground identity, possibly empty when Android omits it.
 */
export declare function parseForegroundState(output: string): ForegroundState;
/**
 * Parse software-keyboard visibility from input-method diagnostics.
 * @param output - `dumpsys input_method` output.
 * @returns Visibility when a supported fact is present.
 */
export declare function parseKeyboardVisible(output: string): boolean | undefined;
/**
 * Parse lock-screen state from window policy diagnostics.
 * @param output - `dumpsys window policy` output.
 * @returns Lock state when a supported fact is present.
 */
export declare function parseLocked(output: string): boolean | undefined;
//# sourceMappingURL=foreground.d.ts.map