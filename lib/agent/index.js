/** Iterative Android Phone run orchestration over the existing Harness Agent loop. */
import { randomUUID } from 'node:crypto';
import z from '@deepseek-ai/schemastery';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { PhoneActionId, PhoneError, PhoneRunId, PhoneRunService, } from "../core/index.js";
import * as ToolPhone from "../tools/index.js";
import { resolveConfig } from "./config.js";
import { PhoneActionExecutor } from "./executor.js";
import { revalidateTapElementAction } from "./elements.js";
import { PHONE_AGENT_PROMPT, PHONE_TERMINAL_PROMPT } from "./prompt.js";
import { serializePhoneActionResult, serializePhoneObservation } from "./serializer.js";
import { PhoneStuckDetector } from "./stuck-detector.js";
import { verifyPhoneAction } from "./verifier.js";
export { classifyPhoneAction, requirePhoneApproval } from "./approval.js";
export { resolveConfig } from "./config.js";
export { PhoneActionExecutor } from "./executor.js";
export { findStablePhoneElement, revalidateTapElementAction } from "./elements.js";
export { PHONE_AGENT_PROMPT, PHONE_TERMINAL_PROMPT } from "./prompt.js";
export { serializePhoneActionResult, serializePhoneObservation } from "./serializer.js";
export { PhoneStuckDetector } from "./stuck-detector.js";
export { verifyPhoneAction } from "./verifier.js";
/** Cordis plugin name used by loader diagnostics. */
export const name = 'phone-agent';
/** Loader-visible Phone run configuration schema. */
export const Config = z.object({
    maxSteps: z.number().default(50),
    taskTimeoutMs: z.number().default(10 * 60_000),
    actionTimeoutMs: z.number().default(10_000),
    maxConsecutiveFailures: z.number().default(5),
    stablePollMs: z.number().default(300),
    stableSamples: z.number().default(3),
    stableTimeoutMs: z.number().default(5_000),
    stableDifferenceThreshold: z.number().default(0.01),
    approvalEnabled: z.boolean().default(true),
    traceScreenshots: z.boolean().default(true),
    maxTraceSteps: z.number().default(100),
});
/** Concrete active-run Provider layered over the existing Agent, Tool, Session, and approval plugins. */
export class PhoneAgentService extends PhoneRunService {
    /** Required Host services; approval and vision remain optional services. */
    static inject = ['phone', 'agents', 'attachments', 'llm', 'systemPrompt', 'tools'];
    /** Loader-visible orchestration configuration. */
    static Config = Config;
    config;
    executor;
    runs = new Map();
    lastViews = new Map();
    terminalFibers = new Map();
    devices = new Map();
    knownDevices = new Map();
    disposing = false;
    /**
     * Register the concrete `ctx.phoneRuns` provider.
     * @param ctx - Host context carrying Agent, Phone, attachment, LLM, prompt, and tool services.
     * @param config - Run limits, stability, approval, and trace policy.
     */
    constructor(ctx, config = {}) {
        super(ctx);
        this.config = resolveConfig(config);
        this.executor = new PhoneActionExecutor(ctx, this.config);
        ctx.on('agent/status', ({ agent, status }) => {
            if (status !== 'idle')
                return;
            const run = this.runs.get(agent);
            if (run?.status === 'running')
                this.stopAbandonedRun(run);
        });
        ctx.on('agent/disposed', ({ agent }) => {
            this.lastViews.delete(agent);
            const terminalFiber = this.terminalFibers.get(agent);
            this.terminalFibers.delete(agent);
            if (terminalFiber !== undefined)
                void terminalFiber.dispose().catch((error) => {
                    ctx.logger.warn('phone-agent: terminal guard disposal failed: %o', error);
                });
            const run = this.runs.get(agent);
            if (run !== undefined)
                void this.stopInternal(run, 'disposed', 'Agent disposed').catch((error) => {
                    ctx.logger.warn('phone-agent: Agent disposal cleanup failed: %o', error);
                });
        });
        ctx.effect(() => async () => {
            this.disposing = true;
            const outcomes = await Promise.allSettled([
                ...[...this.runs.values()].map(run => this.stopInternal(run, 'disposed', 'Phone Agent plugin disposed')),
                ...[...this.terminalFibers.values()].map(fiber => fiber.dispose()),
            ]);
            this.terminalFibers.clear();
            const failures = outcomes.flatMap(outcome => outcome.status === 'rejected' ? [outcome.reason] : []);
            if (failures.length === 1)
                throw failures[0];
            if (failures.length > 1)
                throw new AggregateError(failures, 'Phone Agent teardown failed');
        }, 'phone-agent teardown');
    }
    /**
     * List current provider devices for Remote and GUI selection.
     * @param signal - Cooperative cancellation.
     * @returns Current device records.
     */
    async listDevices(signal) {
        const devices = await this.ctx.phone.list(signal);
        this.publishDeviceSnapshot(devices);
        return devices;
    }
    /**
     * Connect one wireless ADB address through the selected provider.
     * @param address - Valid provider endpoint.
     * @param signal - Cooperative cancellation.
     * @returns Connected record.
     */
    async connect(address, signal) {
        const device = await this.ctx.phone.connect(address, signal);
        this.publishDeviceState(device);
        return device;
    }
    /**
     * Start one Phone run on an idle Agent and unreserved device.
     * @param agent - Existing live Agent whose loop drives decisions.
     * @param request - Concrete device and natural-language task.
     * @param signal - Cooperative startup cancellation.
     * @returns Initial published run view.
     */
    async start(agent, request, signal) {
        if (agent.status !== 'idle')
            throw new PhoneError('PHONE_RUN_NOT_ACTIVE', 'Phone run start requires an idle Agent');
        if (this.runs.has(agent))
            throw new PhoneError('PHONE_DEVICE_BUSY', 'Agent already owns a Phone run');
        if (this.devices.has(request.deviceId))
            throw new PhoneError('PHONE_DEVICE_BUSY', `device ${request.deviceId} is already reserved`);
        const task = request.task.trim();
        if (task.length === 0)
            throw new PhoneError('PHONE_ACTION_REJECTED', 'Phone task must be non-empty');
        await this.clearTerminalScope(agent);
        const device = await this.ctx.phone.open(request.deviceId, signal);
        this.lastViews.delete(agent);
        const startedAt = Date.now();
        const run = {
            id: PhoneRunId(randomUUID()),
            agent,
            device,
            task,
            startedAt,
            updatedAt: startedAt,
            abort: new AbortController(),
            stuck: new PhoneStuckDetector(),
            status: 'starting',
            stepCount: 0,
            consecutiveFailures: 0,
            steps: [],
            queue: Promise.resolve(),
            finalized: false,
        };
        this.runs.set(agent, run);
        this.devices.set(device.id, run);
        try {
            run.fiber = await agent.ctx.plugin(PhoneRunScopePlugin, { owner: this, run });
            const operationSignal = startupSignal(signal, run.abort.signal);
            const capture = await device.getState(operationSignal);
            const observation = await this.prepareObservation(run, capture, operationSignal);
            run.lastObservation = observation.observation;
            run.status = 'running';
            run.updatedAt = Date.now();
            const view = this.view(run);
            this.ctx.emit('phone/agent/started', { agent, run: view });
            this.ctx.emit('phone/observation', { agent, run: view, observation: observation.observation });
            agent.followup(createUserMessage({
                source: { kind: 'plugin', plugin: 'phone-agent' },
                content: modelContent(`Phone task started.\n${observation.text}`, observation.observation),
            }));
            return view;
        }
        catch (error) {
            await this.finalize(run, false);
            throw error;
        }
    }
    /** @inheritdoc */
    async observe(agent, signal) {
        const run = this.requireRun(agent);
        this.assertRunning(run);
        const operationSignal = this.runSignal(run, signal);
        const capture = await run.device.getState(operationSignal);
        const observation = await this.prepareObservation(run, capture, operationSignal);
        run.lastObservation = observation.observation;
        run.updatedAt = Date.now();
        const view = this.view(run);
        this.ctx.emit('phone/observation', { agent, run: view, observation: observation.observation });
        return observation;
    }
    /** @inheritdoc */
    act(agent, action, execution) {
        const run = this.requireRun(agent);
        return this.enqueue(run, () => this.actSerial(run, action, execution));
    }
    /**
     * Return one Agent's bounded current run view.
     * @param agent - Exact run owner.
     * @returns View or undefined before a run starts.
     */
    getView(agent) {
        const run = this.runs.get(agent);
        return run === undefined ? this.lastViews.get(agent) : this.view(run);
    }
    /**
     * Capture a fresh GUI screenshot for one Agent's reserved device.
     * @param agent - Exact run owner.
     * @param signal - Cooperative cancellation.
     * @returns Fresh bounded screenshot.
     */
    async getScreenshot(agent, deviceId, signal) {
        const run = this.runs.get(agent);
        if (run !== undefined) {
            if (deviceId !== undefined && deviceId !== run.device.id) {
                throw new PhoneError('PHONE_DEVICE_BUSY', `Agent run owns ${run.device.id}, not ${deviceId}`);
            }
            return run.device.screenshot(signal);
        }
        if (deviceId === undefined)
            throw new PhoneError('PHONE_RUN_NOT_FOUND', 'select a device before requesting a screenshot');
        const owner = this.devices.get(deviceId);
        if (owner !== undefined && owner.agent !== agent) {
            throw new PhoneError('PHONE_DEVICE_BUSY', `device ${deviceId} is reserved by another Agent`);
        }
        const device = await this.ctx.phone.open(deviceId, signal);
        return device.screenshot(signal);
    }
    /**
     * Pause after the in-flight action verifies and the current Agent activity reaches idle.
     * @param agent - Exact run owner.
     * @returns Paused run view.
     */
    async pause(agent) {
        const run = this.requireRun(agent);
        if (run.status !== 'running')
            throw new PhoneError('PHONE_RUN_NOT_ACTIVE', `cannot pause run in ${run.status}`);
        run.status = 'pausing';
        run.updatedAt = Date.now();
        await run.queue;
        await agent.whenIdle();
        if (run.status === 'pausing') {
            run.status = 'paused';
            run.updatedAt = Date.now();
        }
        return this.view(run);
    }
    /**
     * Resume the same run with a fresh observation and plugin follow-up.
     * @param agent - Exact paused run owner.
     * @returns Running view.
     */
    async resume(agent) {
        const run = this.requireRun(agent);
        if (run.status !== 'paused')
            throw new PhoneError('PHONE_RUN_NOT_ACTIVE', `cannot resume run in ${run.status}`);
        const capture = await run.device.getState(run.abort.signal);
        const observation = await this.prepareObservation(run, capture, run.abort.signal);
        run.lastObservation = observation.observation;
        run.status = 'running';
        run.updatedAt = Date.now();
        agent.followup(createUserMessage({
            source: { kind: 'plugin', plugin: 'phone-agent' },
            content: modelContent(`Resume Phone task: ${run.task}\n${observation.text}`, observation.observation),
        }));
        return this.view(run);
    }
    /**
     * Stop a run requested by the user and await Agent/device quiescence.
     * @param agent - Exact run owner.
     * @returns Terminal stopped view.
     */
    stop(agent) {
        return this.stopInternal(this.requireRun(agent), 'user', 'Stopped by user');
    }
    /** Release a run whose owning Agent turn ended without a terminal Phone action. */
    stopAbandonedRun(run) {
        if (run.finalized || run.status !== 'running')
            return;
        const message = 'Agent turn ended before the Phone task called finish';
        run.abort.abort(new Error(message));
        run.status = 'stopped';
        delete run.pendingStep;
        run.message = message;
        run.updatedAt = Date.now();
        this.appendTerminal(run, false);
        const view = this.view(run);
        this.ctx.emit('phone/agent/stopped', { agent: run.agent, run: view });
        void this.finalize(run).catch((error) => {
            this.ctx.logger.warn('phone-agent: abandoned run cleanup failed: %o', error);
        });
    }
    async actSerial(run, action, execution) {
        this.assertRunning(run);
        if (Date.now() - run.startedAt >= this.config.taskTimeoutMs) {
            return this.limitResult(run, action, execution, 'Phone task timeout reached');
        }
        if (run.stepCount >= this.config.maxSteps) {
            return this.limitResult(run, action, execution, `Phone action limit ${this.config.maxSteps} reached`);
        }
        const startedAt = Date.now();
        const actionId = PhoneActionId(randomUUID());
        run.pendingStep = { step: run.stepCount + 1, actionId, action, phase: 'observing', startedAt };
        run.updatedAt = Date.now();
        const signal = this.runSignal(run, execution.signal);
        let before;
        try {
            before = await run.device.getState(signal);
        }
        catch (error) {
            delete run.pendingStep;
            run.updatedAt = Date.now();
            throw error;
        }
        this.updatePendingPhase(run, 'executing');
        const viewBefore = this.view(run);
        this.ctx.emit('phone/action/started', { agent: run.agent, run: viewBefore, actionId, action });
        if (action.type === 'finish')
            return this.finish(run, actionId, action, before, execution, startedAt);
        let executableAction = action;
        if (action.type === 'tap_element') {
            const revalidated = revalidateTapElementAction(action, run.lastObservation, before.observation);
            if ('error' in revalidated) {
                return this.rejectedAction(run, actionId, action, before, revalidated.error, startedAt);
            }
            executableAction = revalidated.action;
        }
        const executed = await this.executor.execute(run.agent, run.device, before, executableAction, signal, (request) => {
            this.ctx.emit('phone/approval/required', {
                agent: run.agent,
                run: this.view(run),
                action,
                reason: request.reason,
                impact: request.impact,
            });
        }, phase => { this.updatePendingPhase(run, phase); });
        this.updatePendingPhase(run, 'verifying');
        const prepared = await this.prepareObservation(run, executed.after, signal);
        const stuck = run.stuck.record({
            action,
            before: stateSignature(before.observation),
            after: stateSignature(prepared.observation),
            success: executed.verification.success,
            ...(executed.error === undefined ? {} : { errorCode: executed.error.code }),
        });
        const result = {
            actionId,
            action,
            executed: executed.executed,
            verification: executed.verification,
            ...(executed.error === undefined ? {} : { error: executed.error }),
            ...(executed.stability === undefined ? {} : { stability: executed.stability }),
            stuck,
            observation: prepared.observation,
        };
        this.settleStep(run, result, startedAt, before.observation);
        const text = serializePhoneActionResult(result, prepared.text);
        if (run.consecutiveFailures >= this.config.maxConsecutiveFailures) {
            run.status = 'failed';
            run.message = `Phone run stopped after ${run.consecutiveFailures} consecutive failures`;
            run.updatedAt = Date.now();
            execution.concludeTurn();
            this.appendTerminal(run, false);
            this.finalizeWhenIdle(run);
        }
        return { ...result, text };
    }
    async finish(run, actionId, action, before, execution, startedAt) {
        this.updatePendingPhase(run, 'verifying');
        const prepared = await this.prepareObservation(run, before, this.runSignal(run, execution.signal));
        const verification = verifyPhoneAction(before.observation, action, prepared.observation);
        const result = {
            actionId,
            action,
            executed: false,
            verification,
            stuck: { stuck: false },
            observation: prepared.observation,
        };
        this.settleStep(run, result, startedAt, before.observation);
        run.status = action.success ? 'completed' : 'failed';
        run.message = action.message;
        run.updatedAt = Date.now();
        execution.concludeTurn();
        this.appendTerminal(run, action.success);
        this.finalizeWhenIdle(run);
        return { ...result, text: serializePhoneActionResult(result, prepared.text) };
    }
    async rejectedAction(run, actionId, action, capture, error, startedAt) {
        this.updatePendingPhase(run, 'verifying');
        const prepared = await this.prepareObservation(run, capture, run.abort.signal);
        const stuck = run.stuck.record({
            action,
            before: stateSignature(capture.observation),
            after: stateSignature(prepared.observation),
            success: false,
            errorCode: error.code,
        });
        const result = {
            actionId,
            action,
            executed: false,
            verification: { success: false, changed: false, evidence: [error.message] },
            error,
            stuck,
            observation: prepared.observation,
        };
        this.settleStep(run, result, startedAt, capture.observation);
        return { ...result, text: serializePhoneActionResult(result, prepared.text) };
    }
    async limitResult(run, action, execution, message) {
        const startedAt = Date.now();
        const capture = await run.device.getState(this.runSignal(run, execution.signal));
        const result = await this.rejectedAction(run, PhoneActionId(randomUUID()), action, capture, { code: 'PHONE_RUN_LIMIT_REACHED', message }, startedAt);
        run.status = 'failed';
        run.message = message;
        run.updatedAt = Date.now();
        execution.concludeTurn();
        this.appendTerminal(run, false);
        this.finalizeWhenIdle(run);
        return result;
    }
    settleStep(run, result, startedAt, before) {
        run.stepCount++;
        run.consecutiveFailures = result.verification.success ? 0 : run.consecutiveFailures + 1;
        run.lastObservation = result.observation;
        const completedAt = Date.now();
        run.updatedAt = completedAt;
        delete run.pendingStep;
        const step = {
            step: run.stepCount,
            action: result.action,
            result,
            context: stepContext(result.action, before),
            timestamp: completedAt,
            startedAt,
            completedAt,
        };
        run.steps.push(step);
        if (run.steps.length > this.config.maxTraceSteps)
            run.steps.splice(0, run.steps.length - this.config.maxTraceSteps);
        const view = this.view(run);
        const type = result.verification.success ? 'phone/action/completed' : 'phone/action/failed';
        this.ctx.emit(type, { agent: run.agent, run: view, step });
    }
    async prepareObservation(run, capture, signal) {
        const imageCapable = this.config.traceScreenshots && await this.imageCapable(run.agent, signal);
        let observation = capture.observation;
        if (imageCapable) {
            const screenshot = await this.ctx.attachments.saveImage({
                data: capture.screenshot.data,
                mediaType: 'image/png',
                name: `phone-${run.device.id}.png`,
            });
            observation = { ...observation, screenshot };
        }
        let vision;
        if (!imageCapable) {
            const provider = this.ctx.get('phoneVision');
            if (provider !== undefined) {
                try {
                    vision = await provider.analyze({ screenshot: capture.screenshot.data, task: run.task, signal });
                }
                catch (error) {
                    vision = { summary: `Visual analysis unavailable: ${error instanceof Error ? error.message : String(error)}`, visualElements: [] };
                }
            }
        }
        const text = serializePhoneObservation(run.task, observation, vision);
        return { observation, text, ...(vision === undefined ? {} : { vision }) };
    }
    async imageCapable(agent, signal) {
        const routed = agent.session.requestHeader()?.config;
        const provider = routed?.provider ?? agent.options.provider;
        const model = routed?.model ?? agent.options.model;
        if (provider === undefined || model === undefined)
            return false;
        try {
            const info = await this.ctx.llm.resolveModelInfo(provider, model, signal);
            return info.inputModalities?.includes('image') === true;
        }
        catch (_modelMetadataUnavailable) {
            return false;
        }
    }
    appendTerminal(run, success) {
        const view = this.view(run);
        if (success) {
            this.ctx.emit('phone/task/completed', { agent: run.agent, run: view });
        }
        else {
            this.ctx.emit('phone/task/failed', { agent: run.agent, run: view });
        }
    }
    async stopInternal(run, cause, message) {
        if (run.finalized)
            return this.view(run);
        run.status = 'stopping';
        delete run.pendingStep;
        run.message = message;
        run.updatedAt = Date.now();
        run.agent.cancel({ kind: cause });
        run.abort.abort(new Error(message));
        await Promise.allSettled([run.queue, run.agent.whenIdle()]);
        try {
            const finalSignal = AbortSignal.timeout(this.config.actionTimeoutMs);
            const capture = await run.device.getState(finalSignal);
            const prepared = await this.prepareObservation(run, capture, finalSignal);
            run.lastObservation = prepared.observation;
        }
        catch (_boundedFinalObservationUnavailable) {
            // Stop remains authoritative even when a disconnected device cannot provide a final observation.
        }
        run.status = 'stopped';
        run.updatedAt = Date.now();
        this.appendTerminal(run, false);
        const view = this.view(run);
        this.ctx.emit('phone/agent/stopped', { agent: run.agent, run: view });
        await this.finalize(run, cause !== 'disposed');
        return view;
    }
    finalizeWhenIdle(run) {
        void run.agent.whenIdle().then(() => this.finalize(run)).catch((error) => {
            this.ctx.logger.warn('phone-agent: terminal cleanup failed: %o', error);
        });
    }
    async finalize(run, installTerminalGuard = true) {
        if (run.finalized)
            return;
        run.finalized = true;
        const terminalView = this.view(run);
        this.lastViews.set(run.agent, terminalView);
        this.runs.delete(run.agent);
        this.devices.delete(run.device.id);
        await run.fiber?.dispose();
        if (!installTerminalGuard || this.disposing)
            return;
        await this.clearTerminalScope(run.agent);
        const terminalFiber = await run.agent.ctx.plugin(PhoneTerminalScopePlugin, { run: terminalView });
        this.terminalFibers.set(run.agent, terminalFiber);
    }
    /** Remove the safe post-run facade before mounting another active Phone scope. */
    async clearTerminalScope(agent) {
        const terminalFiber = this.terminalFibers.get(agent);
        if (terminalFiber === undefined)
            return;
        this.terminalFibers.delete(agent);
        await terminalFiber.dispose();
    }
    publishDeviceSnapshot(devices) {
        const seen = new Set();
        for (const device of devices) {
            seen.add(device.id);
            this.publishDeviceState(device);
        }
        for (const previous of this.knownDevices.values()) {
            if (seen.has(previous.id) || previous.status !== 'device')
                continue;
            const disconnected = { ...previous, status: 'offline' };
            this.knownDevices.set(previous.id, disconnected);
            this.ctx.emit('phone/disconnected', disconnected);
        }
    }
    publishDeviceState(device) {
        const previous = this.knownDevices.get(device.id);
        this.knownDevices.set(device.id, device);
        if (device.status === 'device' && previous?.status !== 'device') {
            this.ctx.emit('phone/connected', device);
        }
        else if (device.status !== 'device' && previous?.status === 'device') {
            this.ctx.emit('phone/disconnected', device);
        }
    }
    requireRun(agent) {
        const run = this.runs.get(agent);
        if (run === undefined)
            throw new PhoneError('PHONE_RUN_NOT_FOUND', 'Agent does not own a Phone run');
        return run;
    }
    assertRunning(run) {
        if (run.status !== 'running')
            throw new PhoneError('PHONE_RUN_NOT_ACTIVE', `Phone run is ${run.status}`);
    }
    runSignal(run, signal) {
        return AbortSignal.any([run.abort.signal, signal]);
    }
    updatePendingPhase(run, phase) {
        if (run.pendingStep === undefined)
            return;
        run.pendingStep = { ...run.pendingStep, phase };
        run.updatedAt = Date.now();
    }
    enqueue(run, operation) {
        const previous = run.queue;
        let release = () => { };
        run.queue = new Promise((resolve) => { release = resolve; });
        return previous.then(operation).finally(release);
    }
    view(run) {
        const traceStartStep = run.steps[0]?.step ?? run.stepCount + 1;
        return {
            id: run.id,
            deviceId: run.device.id,
            task: run.task,
            status: run.status,
            activity: run.pendingStep?.phase ?? runActivity(run.status),
            stepCount: run.stepCount,
            consecutiveFailures: run.consecutiveFailures,
            startedAt: run.startedAt,
            updatedAt: run.updatedAt,
            ...(run.lastObservation === undefined ? {} : { observation: run.lastObservation }),
            steps: [...run.steps],
            traceStartStep,
            traceTruncated: traceStartStep > 1,
            ...(run.pendingStep === undefined ? {} : { pendingStep: run.pendingStep }),
            ...(run.message === undefined ? {} : { message: run.message }),
        };
    }
}
function runActivity(status) {
    switch (status) {
        case 'starting': return 'starting';
        case 'running': return 'thinking';
        case 'pausing': return 'thinking';
        case 'paused': return 'paused';
        case 'stopping': return 'stopping';
        case 'completed':
        case 'failed':
        case 'stopped': return 'finished';
    }
}
/** Agent-scoped plugin that contributes Phone-only tools, prompt, restriction, and pause gate. */
async function PhoneRunScopePlugin(ctx, options) {
    ctx.tools.restrict({ allow: [] });
    ctx.systemPrompt.section({ name: 'phone-agent:rules', order: 120, text: PHONE_AGENT_PROMPT });
    ctx.on('agent/pre-step', async ({ agent }, next) => {
        if (agent !== options.run.agent)
            return next();
        return options.run.status === 'running' ? next() : { kind: 'reject' };
    });
    await ctx.plugin(ToolPhone);
}
/** Agent-scoped terminal facade that resolves stale calls without touching a device. */
function PhoneTerminalScopePlugin(ctx, options) {
    ctx.systemPrompt.section({ name: 'phone-agent:terminal', order: 120, text: PHONE_TERMINAL_PROMPT });
    ToolPhone.applyInactive(ctx, {
        status: options.run.status,
        ...(options.run.message === undefined ? {} : { message: options.run.message }),
    });
}
/** Combine optional startup cancellation with run ownership. */
function startupSignal(signal, runSignal) {
    return signal === undefined ? runSignal : AbortSignal.any([signal, runSignal]);
}
/** Build model blocks without adding an image to a text-only route. */
function modelContent(text, observation) {
    return [
        { type: 'text', text },
        ...(observation.screenshot === undefined ? [] : [{ type: 'image', attachment: observation.screenshot }]),
    ];
}
/** Combined signature used only for bounded stuck detection. */
function stateSignature(observation) {
    return `${observation.foregroundPackage ?? ''}|${observation.activity ?? ''}|${observation.uiSignature}|${observation.screenshotSignature}`;
}
function stepContext(action, before) {
    const target = actionTarget(action, before);
    return {
        before: {
            observationId: before.id,
            ...(before.foregroundPackage === undefined ? {} : { foregroundPackage: before.foregroundPackage }),
            ...(before.activity === undefined ? {} : { activity: before.activity }),
            uiSignature: before.uiSignature,
            screenshotSignature: before.screenshotSignature,
        },
        ...(target === undefined ? {} : { target: {
                ...('id' in target ? { elementId: target.id } : {}),
                ...(target.contentDescription === undefined ? {} : { accessibilityLabel: target.contentDescription }),
                ...(target.text === undefined ? {} : { text: target.text }),
                role: elementRole(target),
                ...(target.resourceId === undefined ? {} : { resourceId: target.resourceId }),
            } }),
    };
}
function actionTarget(action, observation) {
    if (action.type === 'tap_element')
        return observation.elements.find(element => element.id === action.elementId);
    if (action.type === 'input_text' || action.type === 'replace_text' || action.type === 'press_key') {
        return observation.elements.find(element => element.editable && element.focused);
    }
    if (action.type === 'tap' || action.type === 'long_press') {
        return observation.elements.find((element) => {
            const [left, top, right, bottom] = element.bounds;
            return action.x >= left && action.x <= right && action.y >= top && action.y <= bottom;
        });
    }
    return undefined;
}
function elementRole(element) {
    if (element.editable)
        return 'text_field';
    if (element.scrollable)
        return 'scroll_container';
    if (element.className.endsWith('Button'))
        return 'button';
    if (element.className.endsWith('Switch'))
        return 'switch';
    return element.clickable ? 'control' : 'element';
}
export default PhoneAgentService;
//# sourceMappingURL=index.js.map