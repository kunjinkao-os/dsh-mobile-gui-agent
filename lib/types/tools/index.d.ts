/** Agent-scoped model-facing Phone observation and single-action tools. */
import type { Context } from '@deepseek-ai/cordis';
export { PHONE_ACTION_PARAMETERS, PHONE_ACTION_SCHEMA, PHONE_KEYS, parsePhoneAction } from './schema.ts';
/** Cordis plugin name used by loader diagnostics. */
export declare const name = "tool-phone";
/** Active-run and tool-registry dependencies. */
export declare const inject: string[];
/**
 * Register the two scoped Phone tools on the current context.
 * @param ctx - Agent-scoped context carrying `ctx.phoneRuns` and `ctx.tools`.
 */
export declare function apply(ctx: Context): void;
//# sourceMappingURL=index.d.ts.map