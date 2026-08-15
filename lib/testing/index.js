/** Deterministic scripted Phone provider for unit and assembled tests. */
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as waitTimer } from 'node:timers/promises';
import { PhoneDeviceId, PhoneDeviceRegistry, PhoneError, PhoneObservationId } from "../core/index.js";
/** Deterministic fake device with an observable operation ledger. */
export class FakePhoneDevice {
    script;
    /** Accepted operations in execution order. */
    operations = [];
    screens;
    current;
    /**
     * Create one scripted device.
     * @param script - Finite screen graph and discovery record.
     */
    constructor(script) {
        this.script = script;
        this.screens = new Map(script.screens.map(screen => [screen.id, screen]));
        if (!this.screens.has(script.initialScreen))
            throw new Error(`fake phone initial screen ${script.initialScreen} is missing`);
        this.current = script.initialScreen;
    }
    /** Bound fake device identity. */
    get id() {
        return this.script.device.id;
    }
    /** @inheritdoc */
    getState() {
        return Promise.resolve(this.screen().capture);
    }
    /** @inheritdoc */
    screenshot() {
        return Promise.resolve(this.screen().capture.screenshot);
    }
    /** @inheritdoc */
    getUIHierarchy() {
        const observation = this.screen().capture.observation;
        return Promise.resolve({
            elements: observation.elements,
            signature: observation.uiSignature,
            truncated: observation.hierarchyTruncated,
        });
    }
    /** @inheritdoc */
    tap(x, y) {
        return this.perform({ type: 'tap', x, y });
    }
    /** @inheritdoc */
    longPress(x, y, durationMs) {
        return this.perform({ type: 'long_press', x, y, durationMs });
    }
    /** @inheritdoc */
    swipe(x1, y1, x2, y2, durationMs) {
        return this.perform({ type: 'swipe', x1, y1, x2, y2, durationMs });
    }
    /** @inheritdoc */
    inputText(text) {
        return this.perform({ type: 'input_text', text });
    }
    /** @inheritdoc */
    replaceText(text) {
        return this.perform({ type: 'replace_text', text });
    }
    /** @inheritdoc */
    setupUnicodeInput() {
        return this.perform({ type: 'setup_unicode_input' });
    }
    /** @inheritdoc */
    pressKey(key) {
        return this.perform({ type: 'press_key', key });
    }
    /** @inheritdoc */
    back() {
        return this.perform({ type: 'back' });
    }
    /** @inheritdoc */
    home() {
        return this.perform({ type: 'home' });
    }
    /** @inheritdoc */
    openApp(packageName) {
        return this.perform({ type: 'open_app', packageName });
    }
    /** @inheritdoc */
    async shell(request) {
        await this.perform({ type: 'shell', request });
        return '';
    }
    /** @inheritdoc */
    async wait(ms, signal) {
        await waitTimer(ms, undefined, { signal });
    }
    /** @inheritdoc */
    waitForStableScreen(_options) {
        return Promise.resolve({
            screenshot: this.screen().capture.screenshot,
            stable: true,
            timedOut: false,
            samples: 1,
            difference: 0,
        });
    }
    perform(operation) {
        this.operations.push(operation);
        const transition = this.screen().transitions.find(candidate => JSON.stringify(candidate.operation) === JSON.stringify(operation));
        if (transition === undefined) {
            return Promise.reject(new PhoneError('PHONE_ACTION_REJECTED', `fake screen ${JSON.stringify(this.current)} does not accept ${JSON.stringify(operation)}`));
        }
        if (transition.error !== undefined)
            return Promise.reject(transition.error);
        if (!this.screens.has(transition.to))
            return Promise.reject(new Error(`fake transition target ${transition.to} is missing`));
        this.current = transition.to;
        return Promise.resolve();
    }
    screen() {
        const screen = this.screens.get(this.current);
        if (screen === undefined)
            throw new Error(`fake screen ${this.current} is missing`);
        return screen;
    }
}
/** `ctx.phone` provider whose devices are finite scripted state machines. */
export class FakePhoneDeviceRegistry extends PhoneDeviceRegistry {
    devices;
    /**
     * Register fake scripts as one Phone provider.
     * @param ctx - Cordis context receiving `ctx.phone`.
     * @param scripts - One script per fake device.
     */
    constructor(ctx, scripts) {
        super(ctx);
        this.devices = new Map(scripts.map(script => [script.device.id, new FakePhoneDevice(script)]));
    }
    /** @inheritdoc */
    list() {
        return Promise.resolve([...this.devices.values()].map(device => ({ id: device.id, status: 'device' })));
    }
    /** @inheritdoc */
    connect() {
        return Promise.reject(new PhoneError('PHONE_ACTION_REJECTED', 'fake devices do not support wireless connection'));
    }
    /** @inheritdoc */
    open(id) {
        const device = this.devices.get(id);
        return device === undefined
            ? Promise.reject(new PhoneError('PHONE_DEVICE_NOT_FOUND', `fake device ${JSON.stringify(id)} was not found`))
            : Promise.resolve(device);
    }
    /**
     * Return a fake device for ledger assertions.
     * @param id - Scripted device identity.
     * @returns Exact fake device instance.
     */
    device(id) {
        const device = this.devices.get(id);
        if (device === undefined)
            throw new Error(`fake device ${id} is missing`);
        return device;
    }
}
/**
 * Build a coherent small capture for scripted tests.
 * @param input - Optional geometry, app identity, elements, and state label.
 * @returns Capture with deterministic signatures and valid PNG header bytes.
 */
export function createFakeCapture(input = {}) {
    const deviceId = input.deviceId ?? PhoneDeviceId('fake-1');
    const width = input.width ?? 1080;
    const height = input.height ?? 2400;
    const elements = input.elements ?? [];
    const state = input.state ?? JSON.stringify(elements);
    const timestamp = Date.now();
    const digest = createHash('sha256').update(state).digest('hex');
    const screenshot = {
        data: Buffer.from('89504e470d0a1a0a', 'hex'),
        width,
        height,
        timestamp,
        digest,
        comparisonSignature: Buffer.alloc(32 * 32, digest.charCodeAt(0)).toString('base64'),
    };
    const observation = {
        id: PhoneObservationId(randomUUID()),
        deviceId,
        timestamp,
        width,
        height,
        orientation: width === height ? 'square' : width > height ? 'landscape' : 'portrait',
        screenshotDigest: digest,
        screenshotSignature: screenshot.comparisonSignature,
        ...(input.foregroundPackage === undefined ? {} : { foregroundPackage: input.foregroundPackage }),
        ...(input.activity === undefined ? {} : { activity: input.activity }),
        elements,
        uiSignature: createHash('sha256').update(JSON.stringify(elements)).update(state).digest('hex'),
        hierarchyTruncated: false,
    };
    return { observation, screenshot };
}
//# sourceMappingURL=index.js.map