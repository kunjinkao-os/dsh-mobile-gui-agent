/** ADB Service Provider for the Android Phone capability. */
import z from '@deepseek-ai/schemastery';
import { PhoneDeviceId, PhoneDeviceRegistry, PhoneError } from "../core/index.js";
import { AdbClient } from "./adb-client.js";
import { AdbPhoneDevice } from "./adb-device.js";
import { resolveConfig } from "./config.js";
import { parseAdbDevices, parseWirelessAddress } from "./devices.js";
export { AdbClient } from "./adb-client.js";
export { AdbPhoneDevice } from "./adb-device.js";
export { resolveConfig } from "./config.js";
export { boundsCenter, extractHierarchyXml, parseUiHierarchy, serializeHierarchy } from "./hierarchy.js";
export { parseAdbDevices, parseWirelessAddress } from "./devices.js";
export { decodeScreenshot, screenshotDifference } from "./screenshot.js";
/** Cordis plugin name used by loader diagnostics. */
export const name = 'phone-adb';
/** Services required by the ADB provider. */
export const inject = ['subprocess'];
/** Loader-visible ADB provider configuration schema. */
export const Config = z.object({
    adbPath: z.string().default('adb'),
    unicodeImeApkPath: z.string(),
    commandTimeoutMs: z.number().default(10_000),
    processGraceMs: z.number().default(1_000),
    screenshotMaxBytes: z.number().default(16 * 1024 * 1024),
    hierarchyMaxBytes: z.number().default(4 * 1024 * 1024),
    diagnosticMaxBytes: z.number().default(64 * 1024),
    hierarchyMaxElements: z.number().default(400),
    hierarchyMaxSerializedBytes: z.number().default(64 * 1024),
    hierarchyAttempts: z.number().default(3),
    hierarchyRetryDelayMs: z.number().default(300),
    stablePollMs: z.number().default(300),
    stableSamples: z.number().default(3),
    stableTimeoutMs: z.number().default(5_000),
    stableDifferenceThreshold: z.number().default(0.01),
});
/** Concrete `ctx.phone` registry backed by the configured ADB executable. */
export class AdbPhoneDeviceRegistry extends PhoneDeviceRegistry {
    /** Required subprocess capability for direct class and Loader composition. */
    static inject = ['subprocess'];
    /** Loader-visible provider configuration. */
    static Config = Config;
    config;
    client;
    /**
     * Register an ADB-backed Phone provider.
     * @param ctx - Cordis context carrying the subprocess capability.
     * @param config - Provider deployment configuration.
     */
    constructor(ctx, config = {}) {
        super(ctx);
        this.config = resolveConfig(config);
        this.client = new AdbClient(ctx.subprocess, this.config);
    }
    /** @inheritdoc */
    async list(signal) {
        const result = await this.client.text(['devices', '-l'], this.config.diagnosticMaxBytes, signal);
        return parseAdbDevices(result.stdout);
    }
    /** @inheritdoc */
    async connect(address, signal) {
        const endpoint = parseWirelessAddress(address);
        await this.client.text(['connect', endpoint], this.config.diagnosticMaxBytes, signal);
        const record = (await this.list(signal)).find(device => device.id === endpoint);
        if (record === undefined) {
            throw new PhoneError('PHONE_DEVICE_NOT_FOUND', `ADB connected ${endpoint} but did not list the device`);
        }
        return record;
    }
    /** @inheritdoc */
    async open(id, signal) {
        const record = (await this.list(signal)).find(device => device.id === id);
        if (record === undefined)
            throw new PhoneError('PHONE_DEVICE_NOT_FOUND', `ADB device ${JSON.stringify(id)} was not found`);
        if (record.status === 'offline')
            throw new PhoneError('PHONE_DEVICE_OFFLINE', `ADB device ${JSON.stringify(id)} is offline`);
        if (record.status === 'unauthorized') {
            throw new PhoneError('PHONE_DEVICE_UNAUTHORIZED', `authorize ADB debugging on device ${JSON.stringify(id)}`);
        }
        return new AdbPhoneDevice(PhoneDeviceId(id), this.client, this.config);
    }
}
export default AdbPhoneDeviceRegistry;
//# sourceMappingURL=index.js.map