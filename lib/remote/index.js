/** Typert Remote adapter for the Phone GUI; business behavior remains in `ctx.phoneRuns`. */
var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
import "../core/index.js";
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
/** Host Remote namespace that delegates every call to the abstract Phone run service. */
let PhoneAgentRemote = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _listDevices_decorators;
    let _connect_decorators;
    let _getView_decorators;
    let _getScreenshot_decorators;
    let _start_decorators;
    let _pause_decorators;
    let _resume_decorators;
    let _stop_decorators;
    return class PhoneAgentRemote extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _listDevices_decorators = [Remote('listDevices')];
            _connect_decorators = [Remote('connect')];
            _getView_decorators = [Remote('getView')];
            _getScreenshot_decorators = [Remote('getScreenshot')];
            _start_decorators = [Remote('start')];
            _pause_decorators = [Remote('pause')];
            _resume_decorators = [Remote('resume')];
            _stop_decorators = [Remote('stop')];
            __esDecorate(this, null, _listDevices_decorators, { kind: "method", name: "listDevices", static: false, private: false, access: { has: obj => "listDevices" in obj, get: obj => obj.listDevices }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _connect_decorators, { kind: "method", name: "connect", static: false, private: false, access: { has: obj => "connect" in obj, get: obj => obj.connect }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _getView_decorators, { kind: "method", name: "getView", static: false, private: false, access: { has: obj => "getView" in obj, get: obj => obj.getView }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _getScreenshot_decorators, { kind: "method", name: "getScreenshot", static: false, private: false, access: { has: obj => "getScreenshot" in obj, get: obj => obj.getScreenshot }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _start_decorators, { kind: "method", name: "start", static: false, private: false, access: { has: obj => "start" in obj, get: obj => obj.start }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _pause_decorators, { kind: "method", name: "pause", static: false, private: false, access: { has: obj => "pause" in obj, get: obj => obj.pause }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _resume_decorators, { kind: "method", name: "resume", static: false, private: false, access: { has: obj => "resume" in obj, get: obj => obj.resume }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _stop_decorators, { kind: "method", name: "stop", static: false, private: false, access: { has: obj => "stop" in obj, get: obj => obj.stop }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        /** Agent lookup and Phone run service dependencies. */
        static inject = ['agents', 'phoneRuns'];
        /** Register the `phoneAgent` Remote namespace. */
        constructor(ctx) {
            super(ctx, 'phoneAgent');
            __runInitializers(this, _instanceExtraInitializers);
        }
        /**
         * List current provider devices.
         * @returns Device records including unusable states.
         */
        listDevices() {
            return this.ctx.phoneRuns.listDevices();
        }
        /**
         * Connect one wireless ADB endpoint.
         * @param address - Host and port.
         * @returns Connected device record.
         */
        connect(address) {
            return this.ctx.phoneRuns.connect(address);
        }
        /**
         * Return the exact Agent's current Phone run.
         * @param agent - Typert-resolved live Agent.
         * @returns Run view or undefined before start.
         */
        getView(agent) {
            return this.ctx.phoneRuns.getView(agent);
        }
        /**
         * Capture a screenshot for the active run or selected idle device.
         * @param agent - Typert-resolved live Agent.
         * @param deviceId - Optional selected device before start.
         * @returns Bounded base64 PNG and intrinsic metadata.
         */
        async getScreenshot(agent, deviceId) {
            const screenshot = await this.ctx.phoneRuns.getScreenshot(agent, deviceId);
            return {
                data: Buffer.from(screenshot.data).toString('base64'),
                width: screenshot.width,
                height: screenshot.height,
                timestamp: screenshot.timestamp,
            };
        }
        /**
         * Start one Phone run.
         * @param agent - Typert-resolved live Agent.
         * @param request - Concrete device and task.
         * @returns Initial run view.
         */
        start(agent, request) {
            return this.ctx.phoneRuns.start(agent, request);
        }
        /**
         * Pause one Phone run.
         * @param agent - Typert-resolved live Agent.
         * @returns Paused run view.
         */
        pause(agent) {
            return this.ctx.phoneRuns.pause(agent);
        }
        /**
         * Resume one Phone run.
         * @param agent - Typert-resolved live Agent.
         * @returns Running run view.
         */
        resume(agent) {
            return this.ctx.phoneRuns.resume(agent);
        }
        /**
         * Stop one Phone run.
         * @param agent - Typert-resolved live Agent.
         * @returns Stopped run view after quiescence.
         */
        stop(agent) {
            return this.ctx.phoneRuns.stop(agent);
        }
    };
})();
export { PhoneAgentRemote };
export default PhoneAgentRemote;
//# sourceMappingURL=index.js.map