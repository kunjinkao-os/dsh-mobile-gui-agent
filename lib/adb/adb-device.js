/** Device-bound ADB Phone implementation. */
import { randomUUID } from 'node:crypto';
import { setTimeout as waitTimer } from 'node:timers/promises';
import { PhoneError, PhoneObservationId, } from "../core/index.js";
import { extractHierarchyXml, parseUiHierarchy } from "./hierarchy.js";
import { parseForegroundState, parseKeyboardVisible, parseLocked } from "./foreground.js";
import { decodeScreenshot, screenshotDifference } from "./screenshot.js";
const KEY_CODES = {
    enter: 'KEYCODE_ENTER',
    delete: 'KEYCODE_DEL',
    tab: 'KEYCODE_TAB',
    escape: 'KEYCODE_ESCAPE',
    volume_up: 'KEYCODE_VOLUME_UP',
    volume_down: 'KEYCODE_VOLUME_DOWN',
    power: 'KEYCODE_POWER',
};
/** Android device handle whose every operation is routed through one serial. */
export class AdbPhoneDevice {
    id;
    client;
    config;
    /**
     * Bind a provider client to one usable device.
     * @param id - Concrete ADB serial.
     * @param client - Managed direct-argv client.
     * @param config - Resolved provider limits.
     */
    constructor(id, client, config) {
        this.id = id;
        this.client = client;
        this.config = config;
    }
    /** @inheritdoc */
    async screenshot(signal) {
        const data = await this.client.binary(['-s', this.id, 'exec-out', 'screencap', '-p'], this.config.screenshotMaxBytes, signal);
        return decodeScreenshot(data, Date.now());
    }
    /** @inheritdoc */
    async getUIHierarchy(signal) {
        const screenshot = await this.screenshot(signal);
        return this.captureHierarchy(screenshot.width, screenshot.height, signal);
    }
    /** @inheritdoc */
    async getState(signal) {
        const screenshot = await this.screenshot(signal);
        const [hierarchy, windowState, inputMethod, policy] = await Promise.all([
            this.captureHierarchy(screenshot.width, screenshot.height, signal),
            this.diagnostic(['dumpsys', 'window', 'windows'], signal),
            this.diagnostic(['dumpsys', 'input_method'], signal),
            this.diagnostic(['dumpsys', 'window', 'policy'], signal),
        ]);
        const foreground = parseForegroundState(windowState);
        const observation = {
            id: PhoneObservationId(randomUUID()),
            deviceId: this.id,
            timestamp: screenshot.timestamp,
            width: screenshot.width,
            height: screenshot.height,
            orientation: screenshot.width === screenshot.height
                ? 'square'
                : screenshot.width > screenshot.height ? 'landscape' : 'portrait',
            screenshotDigest: screenshot.digest,
            screenshotSignature: screenshot.comparisonSignature,
            ...(foreground.packageName === undefined ? {} : { foregroundPackage: foreground.packageName }),
            ...(foreground.activity === undefined ? {} : { activity: foreground.activity }),
            ...optionalBoolean('keyboardVisible', parseKeyboardVisible(inputMethod)),
            ...optionalBoolean('locked', parseLocked(policy)),
            elements: hierarchy.elements,
            uiSignature: hierarchy.signature,
            hierarchyTruncated: hierarchy.truncated,
        };
        return { observation, screenshot };
    }
    /** @inheritdoc */
    async tap(x, y, signal) {
        await this.assertCoordinates([[x, y]], signal);
        await this.runShell(['input', 'tap', String(x), String(y)], signal);
    }
    /** @inheritdoc */
    async longPress(x, y, durationMs, signal) {
        await this.assertCoordinates([[x, y]], signal);
        await this.runShell(['input', 'swipe', String(x), String(y), String(x), String(y), String(durationMs)], signal);
    }
    /** @inheritdoc */
    async swipe(x1, y1, x2, y2, durationMs, signal) {
        await this.assertCoordinates([[x1, y1], [x2, y2]], signal);
        await this.runShell(['input', 'swipe', String(x1), String(y1), String(x2), String(y2), String(durationMs)], signal);
    }
    /** @inheritdoc */
    async inputText(text, signal) {
        if (/[^\u0020-\u007e]/u.test(text)) {
            throw new PhoneError('PHONE_UNICODE_INPUT_UNSUPPORTED', 'ADB input text cannot reliably enter this Unicode string without an installed input method');
        }
        await this.runShell(['input', 'text', escapeInputText(text)], signal);
    }
    /** @inheritdoc */
    async pressKey(key, signal) {
        await this.runShell(['input', 'keyevent', KEY_CODES[key]], signal);
    }
    /** @inheritdoc */
    async back(signal) {
        await this.runShell(['input', 'keyevent', 'KEYCODE_BACK'], signal);
    }
    /** @inheritdoc */
    async home(signal) {
        await this.runShell(['input', 'keyevent', 'KEYCODE_HOME'], signal);
    }
    /** @inheritdoc */
    async openApp(packageName, signal) {
        const normalized = packageName.trim();
        if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/u.test(normalized)) {
            throw new PhoneError('PHONE_PACKAGE_NOT_LAUNCHABLE', `invalid Android package name ${JSON.stringify(packageName)}`);
        }
        const resolution = await this.runShell(['cmd', 'package', 'resolve-activity', '--brief', normalized], signal);
        const component = resolution.split(/\r?\n/u).map(line => line.trim()).find(line => line.includes('/'));
        if (component === undefined || !/^[A-Za-z0-9._]+\/[A-Za-z0-9.$_]+$/u.test(component)) {
            throw new PhoneError('PHONE_PACKAGE_NOT_LAUNCHABLE', `Android package ${JSON.stringify(normalized)} has no launcher activity`);
        }
        await this.runShell(['am', 'start', '-n', component], signal);
    }
    /** @inheritdoc */
    async shell(request, signal) {
        if (!Number.isSafeInteger(request.maxOutputBytes) || request.maxOutputBytes < 1
            || request.maxOutputBytes > this.config.hierarchyMaxBytes) {
            throw new PhoneError('PHONE_ACTION_REJECTED', 'classified Phone shell output cap is invalid');
        }
        return this.runShell(request.argv, signal, request.maxOutputBytes);
    }
    /** @inheritdoc */
    async wait(ms, signal) {
        await waitTimer(ms, undefined, { signal });
    }
    /** @inheritdoc */
    async waitForStableScreen(options, signal) {
        const deadline = Date.now() + options.timeoutMs;
        let previous = await this.screenshot(signal);
        let stable = 0;
        let samples = 1;
        let difference = 1;
        while (Date.now() < deadline) {
            await this.wait(Math.min(options.pollMs, Math.max(1, deadline - Date.now())), signal);
            const current = await this.screenshot(signal);
            samples++;
            difference = screenshotDifference(previous.comparisonSignature, current.comparisonSignature);
            stable = difference <= options.differenceThreshold ? stable + 1 : 0;
            previous = current;
            if (stable >= options.stableSamples) {
                return { screenshot: current, stable: true, timedOut: false, samples, difference };
            }
        }
        return { screenshot: previous, stable: false, timedOut: true, samples, difference };
    }
    async captureHierarchy(width, height, signal) {
        const xml = await this.dumpHierarchy(signal);
        return parseUiHierarchy(xml, {
            width,
            height,
            maxElements: this.config.hierarchyMaxElements,
            maxSerializedBytes: this.config.hierarchyMaxSerializedBytes,
        });
    }
    async dumpHierarchy(signal) {
        let cause;
        for (let attempt = 1; attempt <= this.config.hierarchyAttempts; attempt++) {
            try {
                return await this.dumpHierarchyOnce(signal);
            }
            catch (error) {
                signal?.throwIfAborted();
                cause = error;
                if (attempt < this.config.hierarchyAttempts) {
                    await this.wait(this.config.hierarchyRetryDelayMs, signal);
                }
            }
        }
        throw new PhoneError('PHONE_HIERARCHY_INVALID', `UIAutomator did not return XML after ${this.config.hierarchyAttempts} attempts`, cause);
    }
    async dumpHierarchyOnce(signal) {
        try {
            const direct = await this.client.text(['-s', this.id, 'shell', 'uiautomator', 'dump', '/dev/tty'], this.config.hierarchyMaxBytes, signal);
            return extractHierarchyXml(direct.stdout);
        }
        catch (_deviceDoesNotSupportDevTtyDump) {
            const remotePath = `/data/local/tmp/dsh-phone-${randomUUID()}.xml`;
            try {
                await this.client.text(['-s', this.id, 'shell', 'uiautomator', 'dump', remotePath], this.config.diagnosticMaxBytes, signal);
                const result = await this.client.text(['-s', this.id, 'exec-out', 'cat', remotePath], this.config.hierarchyMaxBytes, signal);
                return extractHierarchyXml(result.stdout);
            }
            finally {
                try {
                    await this.client.text(['-s', this.id, 'shell', 'rm', '-f', remotePath], this.config.diagnosticMaxBytes, signal);
                }
                catch (_bestEffortDeviceTempCleanup) {
                    // The randomized file contains only public accessibility XML and Android may already have removed it.
                }
            }
        }
    }
    async diagnostic(argv, signal) {
        try {
            return await this.runShell(argv, signal);
        }
        catch (_optionalAndroidDiagnosticUnavailable) {
            return '';
        }
    }
    async runShell(argv, signal, maxOutputBytes = this.config.diagnosticMaxBytes) {
        const result = await this.client.text(['-s', this.id, 'shell', ...argv], maxOutputBytes, signal);
        return result.stdout;
    }
    async assertCoordinates(points, signal) {
        for (const [x, y] of points) {
            if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
                throw new PhoneError('PHONE_COORDINATE_OUT_OF_BOUNDS', 'Phone coordinates must be safe integers');
            }
        }
        const screenshot = await this.screenshot(signal);
        for (const [x, y] of points) {
            if (x < 0 || y < 0 || x >= screenshot.width || y >= screenshot.height) {
                throw new PhoneError('PHONE_COORDINATE_OUT_OF_BOUNDS', `coordinate (${x},${y}) is outside ${screenshot.width}x${screenshot.height}`);
            }
        }
    }
}
/** Escape the argument format parsed by Android's `input text` command. */
function escapeInputText(text) {
    return text.replace(/%/gu, '%25').replace(/ /gu, '%s').replace(/([\\&<>;()|'"`$])/gu, '\\$1');
}
/** Add an optional boolean without assigning an explicit undefined. */
function optionalBoolean(key, value) {
    return value === undefined ? {} : { [key]: value };
}
//# sourceMappingURL=adb-device.js.map