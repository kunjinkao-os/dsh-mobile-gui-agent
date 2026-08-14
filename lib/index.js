/** Installable DeepSeek Harness plugin composing Android device, Agent, and GUI Remote roles. */
import z from '@deepseek-ai/schemastery';
import * as Adb from "./adb/index.js";
import * as Agent from "./agent/index.js";
import { PhoneAgentRemote } from "./remote/index.js";
export * from "./core/index.js";
export * from "./remote/index.js";
export * as Adb from "./adb/index.js";
export * as PhoneAgent from "./agent/index.js";
export * as PhoneTools from "./tools/index.js";
export { AdbClient, AdbPhoneDevice, AdbPhoneDeviceRegistry } from "./adb/index.js";
export { PhoneAgentService } from "./agent/index.js";
/** Cordis plugin name used by loader diagnostics. */
export const name = 'mobile-gui-agent';
/** Host services required by the composed Phone plugin. */
export const inject = ['subprocess', 'agents', 'attachments', 'llm', 'systemPrompt', 'tools'];
/** Loader-visible standalone plugin configuration. */
export const Config = z.object({
    adb: Adb.Config,
    agent: Agent.Config,
});
/**
 * Mount all Phone capability roles beneath one Loader-owned plugin fiber.
 * @param ctx - Harness Host context with the standard base and Web services.
 * @param config - Validated ADB and Agent configuration.
 */
export async function apply(ctx, config) {
    await ctx.plugin(Adb.AdbPhoneDeviceRegistry, config.adb);
    await ctx.plugin(Agent.PhoneAgentService, config.agent);
    await ctx.plugin(PhoneAgentRemote);
}
export default apply;
//# sourceMappingURL=index.js.map