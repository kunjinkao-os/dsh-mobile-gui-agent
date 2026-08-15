/** Stable semantic element matching across independently captured hierarchies. */
/**
 * Find one unique element using attributes that should survive text and list-order changes.
 * @param target - Element from an earlier observation.
 * @param elements - Elements in a fresh observation.
 * @returns The unique stable match, otherwise undefined.
 */
export function findStablePhoneElement(target, elements) {
    const matches = elements.filter(element => element.className === target.className
        && element.resourceId === target.resourceId
        && element.contentDescription === target.contentDescription
        && sameBounds(element.bounds, target.bounds));
    return matches.length === 1 ? matches[0] : undefined;
}
/**
 * Revalidate only a semantic tap target instead of rejecting unrelated screen changes.
 * @param action - Model-authored semantic tap.
 * @param visible - Last observation actually shown to the model.
 * @param fresh - Fresh pre-action observation.
 * @returns A fresh observation-local action or a structured stale rejection.
 */
export function revalidateTapElementAction(action, visible, fresh) {
    if (visible === undefined || action.observationId !== visible.id) {
        return stale('element action does not reference the last model-visible observation');
    }
    const originalTarget = visible.elements.find(element => element.id === action.elementId);
    if (originalTarget === undefined) {
        return stale(`element ${action.elementId} is absent from the model-visible observation`);
    }
    const target = findStablePhoneElement(originalTarget, fresh.elements);
    if (target === undefined) {
        return stale(`element ${action.elementId} moved, changed identity, disappeared, or became ambiguous`);
    }
    return {
        action: {
            type: 'tap_element',
            observationId: fresh.id,
            elementId: target.id,
        },
        target,
    };
}
/** Exact bounds equality prevents clicks after target movement. */
function sameBounds(left, right) {
    return left.every((value, index) => value === right[index]);
}
/** Build one consistent stale-target result. */
function stale(message) {
    return { error: { code: 'PHONE_STALE_OBSERVATION', message } };
}
//# sourceMappingURL=elements.js.map