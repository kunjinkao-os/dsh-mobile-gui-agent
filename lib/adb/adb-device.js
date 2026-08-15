/** Device-bound ADB Phone implementation. */
import { randomUUID } from 'node:crypto';
import { setTimeout as waitTimer } from 'node:timers/promises';
import { PhoneError, PhoneObservationId, throwIfPhoneAborted, } from "../core/index.js";
import { extractHierarchyXml, parseUiHierarchy } from "./hierarchy.js";
import { inferForegroundPackage, parseForegroundState, parseKeyboardVisible, parseLocked } from "./foreground.js";
import { decodeScreenshot, screenshotDifference } from "./screenshot.js";
import { ADB_KEYBOARD, adbKeyboardAvailability, isAdbKeyboardComponent, selectedInputMethod, } from "./unicode-ime.js";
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
        const [hierarchy, windowState, activityState, inputMethod, policy] = await Promise.all([
            this.captureHierarchy(screenshot.width, screenshot.height, signal),
            this.diagnostic(['dumpsys', 'window', 'windows'], signal),
            this.diagnostic(['dumpsys', 'activity', 'activities'], signal),
            this.diagnostic(['dumpsys', 'input_method'], signal),
            this.diagnostic(['dumpsys', 'window', 'policy'], signal),
        ]);
        const foreground = parseForegroundState(`${windowState}\n${activityState}`);
        const foregroundPackage = foreground.packageName ?? inferForegroundPackage(hierarchy.elements);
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
            ...(foregroundPackage === undefined ? {} : { foregroundPackage }),
            ...(foreground.activity === undefined ? {} : { activity: foreground.activity }),
            ...optionalBoolean('keyboardVisible', parseKeyboardVisible(`${inputMethod}\n${windowState}`)),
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
            await this.withAdbKeyboard(signal, async () => {
                await this.broadcastAdbKeyboard(ADB_KEYBOARD.inputAction, text, signal);
            });
            return;
        }
        await this.runShell(['input', 'text', escapeInputText(text)], signal);
    }
    /** @inheritdoc */
    async replaceText(text, signal) {
        if (/[^\u0020-\u007e]/u.test(text)) {
            await this.withAdbKeyboard(signal, async () => {
                await this.broadcastAdbKeyboard(ADB_KEYBOARD.clearAction, undefined, signal);
                await this.broadcastAdbKeyboard(ADB_KEYBOARD.inputAction, text, signal);
            });
            return;
        }
        await this.runShell(['input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_A'], signal);
        await this.runShell(['input', 'keyevent', 'KEYCODE_DEL'], signal);
        if (text.length > 0)
            await this.runShell(['input', 'text', escapeInputText(text)], signal);
    }
    /** @inheritdoc */
    async setupUnicodeInput(signal) {
        let state = await this.adbKeyboardState(signal);
        if (state.availability !== 'ready' && selectedInputMethod(state.selected) === undefined) {
            throw new PhoneError('PHONE_UNICODE_INPUT_UNSUPPORTED', 'Unicode input helper cannot be set up safely because the current input method could not be identified for restoration');
        }
        if (state.availability === 'not-installed') {
            const apkPath = this.config.unicodeImeApkPath;
            if (apkPath === undefined) {
                throw new PhoneError('PHONE_UNICODE_INPUT_UNSUPPORTED', 'Unicode input helper is not installed; configure adb.unicodeImeApkPath with an absolute path to a reviewed ADB Keyboard APK, restart the plugin, then run setup_unicode_input again');
            }
            await this.client.text(['-s', this.id, 'install', '-r', apkPath], this.config.diagnosticMaxBytes, signal);
            state = await this.adbKeyboardState(signal);
            if (state.availability === 'not-installed') {
                throw new PhoneError('PHONE_ADB_FAILED', `ADB reported a successful install but ${ADB_KEYBOARD.component} is still unavailable`);
            }
        }
        await this.withAdbKeyboard(signal, async () => { }, state);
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
                throwIfPhoneAborted(signal, 'UI hierarchy capture was cancelled');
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
    /** Read the supported helper's install, enabled, and selection state. */
    async adbKeyboardState(signal) {
        const [installed, enabled, selected] = await Promise.all([
            this.runShell(['ime', 'list', '-a', '-s'], signal),
            this.runShell(['settings', 'get', 'secure', 'enabled_input_methods'], signal),
            this.runShell(['settings', 'get', 'secure', 'default_input_method'], signal),
        ]);
        return { availability: adbKeyboardAvailability(installed, enabled, selected), selected };
    }
    /** Use an installed helper temporarily, always restoring the user's selected and enabled IME state. */
    async withAdbKeyboard(signal, operation, knownState) {
        const state = knownState ?? await this.adbKeyboardState(signal);
        if (state.availability === 'ready') {
            await operation();
            return;
        }
        if (state.availability === 'not-installed') {
            throw new PhoneError('PHONE_UNICODE_INPUT_UNSUPPORTED', adbKeyboardUnavailableMessage(state.availability));
        }
        const previous = selectedInputMethod(state.selected);
        if (previous === undefined) {
            throw new PhoneError('PHONE_UNICODE_INPUT_UNSUPPORTED', 'Unicode input helper cannot be selected safely because the current input method could not be identified for restoration');
        }
        const enableTemporarily = state.availability === 'not-enabled';
        const selectTemporarily = !isAdbKeyboardComponent(previous);
        let enabled = false;
        let selected = false;
        try {
            if (enableTemporarily) {
                enabled = true;
                await this.runShell(['ime', 'enable', ADB_KEYBOARD.component], signal);
            }
            if (selectTemporarily) {
                selected = true;
                await this.runShell(['ime', 'set', ADB_KEYBOARD.component], signal);
            }
            const ready = await this.adbKeyboardState(signal);
            if (ready.availability !== 'ready') {
                throw new PhoneError('PHONE_ADB_FAILED', `ADB could not activate the Unicode input helper: ${adbKeyboardUnavailableMessage(ready.availability)}`);
            }
            await operation();
        }
        finally {
            const cleanupSignal = AbortSignal.timeout(this.config.commandTimeoutMs);
            try {
                if (selected)
                    await this.runShell(['ime', 'set', previous], cleanupSignal);
            }
            finally {
                if (enabled)
                    await this.runShell(['ime', 'disable', ADB_KEYBOARD.component], cleanupSignal);
            }
        }
    }
    /** Send one package-scoped ADB Keyboard broadcast with optional UTF-8 Base64 text. */
    async broadcastAdbKeyboard(action, text, signal) {
        await this.runShell([
            'am',
            'broadcast',
            '-a',
            action,
            '-p',
            ADB_KEYBOARD.packageName,
            ...(text === undefined ? [] : ['--es', 'msg', Buffer.from(text, 'utf8').toString('base64')]),
        ], signal);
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
/** Explain the exact user-owned helper prerequisite without silently mutating the device. */
function adbKeyboardUnavailableMessage(availability) {
    const prerequisite = availability === 'not-installed'
        ? 'not installed'
        : availability === 'not-enabled' ? 'not enabled' : 'not selected as the current input method';
    return `Unicode input is unavailable because ADB Keyboard (${ADB_KEYBOARD.component}) is ${prerequisite}`;
}
/** Add an optional boolean without assigning an explicit undefined. */
function optionalBoolean(key, value) {
    return value === undefined ? {} : { [key]: value };
}
//# sourceMappingURL=adb-device.js.map