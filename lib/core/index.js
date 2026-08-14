/** Phone capability Service Definitions for providers and Agent consumers. */
import { Service } from '@deepseek-ai/cordis';
export * from "./brand.js";
export * from "./error.js";
/** Abstract Android device discovery and handle provider registered as `ctx.phone`. */
export class PhoneDeviceRegistry extends Service {
    /** Register the provider on the Phone service key. */
    constructor(ctx) {
        super(ctx, 'phone');
    }
}
/** Abstract active-run service consumed by scoped Phone tools and Remote adapters. */
export class PhoneRunService extends Service {
    /** Register the active-run provider on `ctx.phoneRuns`. */
    constructor(ctx) {
        super(ctx, 'phoneRuns');
    }
}
/** Optional screenshot-analysis provider registered as `ctx.phoneVision`. */
export class PhoneVisionProvider extends Service {
    /** Register the provider on the optional visual-analysis service key. */
    constructor(ctx) {
        super(ctx, 'phoneVision');
    }
}
//# sourceMappingURL=index.js.map