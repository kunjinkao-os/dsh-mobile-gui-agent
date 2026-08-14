/** Deterministic before/after Phone action verification. */
/**
 * Compare independent UI evidence after one device action.
 * @param before - Fresh pre-action observation.
 * @param action - Executed action.
 * @param after - Fresh stable post-action observation.
 * @param target - Semantic target resolved before execution, when any.
 * @returns Verification success, change fact, and evidence statements.
 */
export function verifyPhoneAction(before, action, after, target) {
    const evidence = [];
    const appChanged = before.foregroundPackage !== after.foregroundPackage;
    const activityChanged = before.activity !== after.activity;
    const geometryChanged = before.width !== after.width || before.height !== after.height;
    const uiChanged = before.uiSignature !== after.uiSignature;
    const screenshotChanged = before.screenshotSignature !== after.screenshotSignature;
    if (appChanged)
        evidence.push(`foreground package changed from ${before.foregroundPackage ?? 'unknown'} to ${after.foregroundPackage ?? 'unknown'}`);
    if (activityChanged)
        evidence.push(`activity changed from ${before.activity ?? 'unknown'} to ${after.activity ?? 'unknown'}`);
    if (geometryChanged)
        evidence.push(`display changed from ${before.width}x${before.height} to ${after.width}x${after.height}`);
    if (uiChanged)
        evidence.push('compact UI hierarchy changed');
    if (screenshotChanged)
        evidence.push('screenshot changed');
    const changed = appChanged || activityChanged || geometryChanged || uiChanged || screenshotChanged;
    if (target?.checked !== undefined) {
        const matching = after.elements.find(element => element.fingerprint === target.fingerprint)
            ?? after.elements.find(element => element.resourceId !== undefined && element.resourceId === target.resourceId);
        if (matching?.checked !== undefined && matching.checked !== target.checked) {
            evidence.push(`target checked changed from ${String(target.checked)} to ${String(matching.checked)}`);
            return { success: true, changed: true, evidence };
        }
    }
    if (action.type === 'open_app') {
        const success = after.foregroundPackage === action.packageName;
        if (success)
            evidence.push(`foreground package is ${action.packageName}`);
        else
            evidence.push(`foreground package is ${after.foregroundPackage ?? 'unknown'}, expected ${action.packageName}`);
        return { success, changed, evidence };
    }
    if (action.type === 'wait') {
        evidence.push(changed ? 'screen settled after observable change' : 'screen remained stable');
        return { success: true, changed, evidence };
    }
    if (action.type === 'finish') {
        evidence.push('terminal decision used a fresh observation');
        return { success: true, changed, evidence };
    }
    if (!changed)
        evidence.push('no foreground, hierarchy, geometry, or screenshot change was observed');
    return { success: changed, changed, evidence };
}
//# sourceMappingURL=verifier.js.map