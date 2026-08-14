/** Agent-scoped model-facing Phone observation and single-action tools. */
import { snapshotJsonValue } from '@deepseek-ai/dsh-session';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { PHONE_ACTION_PARAMETERS, parsePhoneAction } from "./schema.js";
export { PHONE_ACTION_PARAMETERS, PHONE_ACTION_SCHEMA, PHONE_KEYS, parsePhoneAction } from "./schema.js";
/** Cordis plugin name used by loader diagnostics. */
export const name = 'tool-phone';
/** Active-run and tool-registry dependencies. */
export const inject = ['tools', 'phoneRuns'];
const screenshotSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
        attachmentId: { type: 'string', required: true },
        mediaType: { type: 'string', required: true, enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] },
        bytes: { type: 'integer', required: true },
        width: { type: 'integer', required: true },
        height: { type: 'integer', required: true },
        name: { type: 'string' },
    },
};
const TOOL_OUTPUT_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: {
        text: { type: 'string', required: true },
        payload: { type: 'json', required: true },
        screenshot: screenshotSchema,
    },
};
const toolOutput = {
    schema: TOOL_OUTPUT_SCHEMA,
    render: (_args, value) => [
        { type: 'text', text: value.text },
        ...(value.screenshot === undefined
            ? []
            : [{ type: 'image', attachment: value.screenshot }]),
    ],
};
/**
 * Register the two scoped Phone tools on the current context.
 * @param ctx - Agent-scoped context carrying `ctx.phoneRuns` and `ctx.tools`.
 */
export function apply(ctx) {
    ctx.tools.register(defineTool({
        name: 'phone_observe',
        description: 'Observe the current Android screen and compact interactive UI before choosing one action.',
        parameters: {},
        output: toolOutput,
        async execute(_args, execution) {
            const result = await ctx.phoneRuns.observe(requireAgent(execution), execution.signal);
            return outputValue(result.text, result, result.observation.screenshot);
        },
    }));
    ctx.tools.register(defineTool({
        name: 'phone_act',
        description: 'Execute exactly one Android action, wait for stabilization, verify it, and return the next observation.',
        parameters: PHONE_ACTION_PARAMETERS,
        output: toolOutput,
        async execute(args, execution) {
            const result = await ctx.phoneRuns.act(requireAgent(execution), parsePhoneAction(args.action), execution);
            return outputValue(result.text, result, result.observation.screenshot);
        },
    }));
}
/** Require the Agent ownership that gives a Phone run meaning. */
function requireAgent(execution) {
    if (execution.agent === undefined)
        throw new Error('Phone tools require an owning Agent');
    return execution.agent;
}
/** Convert a typed result to the lossless JSON output boundary. */
function outputValue(text, result, screenshot) {
    const payload = snapshotJsonValue(result);
    if (payload === undefined)
        throw new Error('Phone tool result is not lossless JSON');
    return {
        text,
        payload,
        ...(screenshot === undefined ? {} : { screenshot }),
    };
}
//# sourceMappingURL=index.js.map