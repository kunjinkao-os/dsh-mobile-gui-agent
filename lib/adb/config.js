/** ADB provider configuration and explicit default resolution. */
import { isAbsolute } from 'node:path';
/**
 * Validate and materialize every ADB provider default.
 * @param config - Loader-parsed partial configuration.
 * @returns Complete configuration.
 */
export function resolveConfig(config) {
    const resolved = {
        adbPath: config.adbPath ?? 'adb',
        ...(config.unicodeImeApkPath === undefined ? {} : { unicodeImeApkPath: config.unicodeImeApkPath }),
        commandTimeoutMs: config.commandTimeoutMs ?? 10_000,
        processGraceMs: config.processGraceMs ?? 1_000,
        screenshotMaxBytes: config.screenshotMaxBytes ?? 16 * 1024 * 1024,
        hierarchyMaxBytes: config.hierarchyMaxBytes ?? 4 * 1024 * 1024,
        diagnosticMaxBytes: config.diagnosticMaxBytes ?? 64 * 1024,
        hierarchyMaxElements: config.hierarchyMaxElements ?? 400,
        hierarchyMaxSerializedBytes: config.hierarchyMaxSerializedBytes ?? 64 * 1024,
        hierarchyAttempts: config.hierarchyAttempts ?? 3,
        hierarchyRetryDelayMs: config.hierarchyRetryDelayMs ?? 300,
        stablePollMs: config.stablePollMs ?? 300,
        stableSamples: config.stableSamples ?? 3,
        stableTimeoutMs: config.stableTimeoutMs ?? 5_000,
        stableDifferenceThreshold: config.stableDifferenceThreshold ?? 0.01,
    };
    if (resolved.adbPath.trim().length === 0)
        throw new Error('phone-adb: adbPath must be non-empty');
    if (resolved.unicodeImeApkPath !== undefined) {
        if (resolved.unicodeImeApkPath.trim().length === 0) {
            throw new Error('phone-adb: unicodeImeApkPath must be non-empty when configured');
        }
        if (!isAbsolute(resolved.unicodeImeApkPath)) {
            throw new Error('phone-adb: unicodeImeApkPath must be an absolute path');
        }
    }
    const positiveIntegers = [
        'commandTimeoutMs',
        'processGraceMs',
        'screenshotMaxBytes',
        'hierarchyMaxBytes',
        'diagnosticMaxBytes',
        'hierarchyMaxElements',
        'hierarchyMaxSerializedBytes',
        'hierarchyAttempts',
        'hierarchyRetryDelayMs',
        'stablePollMs',
        'stableSamples',
        'stableTimeoutMs',
    ];
    for (const key of positiveIntegers) {
        const value = resolved[key];
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
            throw new Error(`phone-adb: ${key} must be a positive safe integer`);
        }
    }
    if (!Number.isFinite(resolved.stableDifferenceThreshold)
        || resolved.stableDifferenceThreshold < 0
        || resolved.stableDifferenceThreshold > 1) {
        throw new Error('phone-adb: stableDifferenceThreshold must be between 0 and 1');
    }
    return resolved;
}
//# sourceMappingURL=config.js.map