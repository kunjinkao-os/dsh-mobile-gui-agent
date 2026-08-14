/** Strict Phone action tool schema and wire conversion. */
import { PhoneObservationId } from "../core/index.js";
/** Phone key names accepted on the model wire. */
export const PHONE_KEYS = ['enter', 'delete', 'tab', 'escape', 'volume_up', 'volume_down', 'power'];
const requiredString = () => ({ type: 'string', required: true });
const optionalInteger = () => ({ type: 'integer' });
const requiredInteger = () => ({ type: 'integer', required: true });
const requiredBoolean = () => ({ type: 'boolean', required: true });
const literal = (value) => ({ type: 'string', const: value, required: true });
const enumString = (values) => ({ type: 'string', enum: values, required: true });
const object = (properties) => ({
    type: 'object',
    additionalProperties: false,
    properties,
});
/** Exact-one schema for all model-selectable Phone actions. */
export const PHONE_ACTION_SCHEMA = {
    oneOf: [
        object({ type: literal('tap_element'), observation_id: requiredString(), element_id: requiredInteger() }),
        object({ type: literal('tap'), x: requiredInteger(), y: requiredInteger() }),
        object({ type: literal('long_press'), x: requiredInteger(), y: requiredInteger(), duration_ms: optionalInteger() }),
        object({ type: literal('swipe'), x1: requiredInteger(), y1: requiredInteger(), x2: requiredInteger(), y2: requiredInteger(), duration_ms: optionalInteger() }),
        object({ type: literal('input_text'), text: requiredString() }),
        object({ type: literal('press_key'), key: enumString(PHONE_KEYS) }),
        object({ type: literal('back') }),
        object({ type: literal('home') }),
        object({ type: literal('open_app'), package_name: requiredString() }),
        object({ type: literal('wait'), ms: requiredInteger() }),
        object({ type: literal('finish'), success: requiredBoolean(), message: requiredString() }),
    ],
};
/** Complete `phone_act` parameter root. */
export const PHONE_ACTION_PARAMETERS = {
    action: { ...PHONE_ACTION_SCHEMA, required: true },
};
/**
 * Convert one schema-validated wire action into the shared canonical union.
 * @param value - Value accepted by {@link PHONE_ACTION_SCHEMA}.
 * @returns Canonical camelCase action.
 */
export function parsePhoneAction(value) {
    const action = value;
    switch (action.type) {
        case 'tap_element':
            return {
                type: 'tap_element',
                observationId: PhoneObservationId(nonEmptyString(action.observation_id, 'observation_id')),
                elementId: positiveInteger(action.element_id, 'element_id'),
            };
        case 'tap':
            return { type: 'tap', x: integer(action.x, 'x'), y: integer(action.y, 'y') };
        case 'long_press':
            return {
                type: 'long_press',
                x: integer(action.x, 'x'),
                y: integer(action.y, 'y'),
                ...optionalDuration(action.duration_ms),
            };
        case 'swipe':
            return {
                type: 'swipe',
                x1: integer(action.x1, 'x1'),
                y1: integer(action.y1, 'y1'),
                x2: integer(action.x2, 'x2'),
                y2: integer(action.y2, 'y2'),
                ...optionalDuration(action.duration_ms),
            };
        case 'input_text':
            return { type: 'input_text', text: nonEmptyString(action.text, 'text', false) };
        case 'press_key':
            return { type: 'press_key', key: phoneKey(action.key) };
        case 'back': return { type: 'back' };
        case 'home': return { type: 'home' };
        case 'open_app': return { type: 'open_app', packageName: nonEmptyString(action.package_name, 'package_name') };
        case 'wait': return { type: 'wait', ms: boundedPositiveInteger(action.ms, 'ms', 60_000) };
        case 'finish':
            return {
                type: 'finish',
                success: action.success,
                message: nonEmptyString(action.message, 'message'),
            };
        default: throw new Error(`phone_act: unknown action type ${JSON.stringify(action.type)}`);
    }
}
/** Materialize a bounded optional duration. */
function optionalDuration(value) {
    return value === undefined ? {} : { durationMs: boundedPositiveInteger(value, 'duration_ms', 60_000) };
}
/** Require a safe integer. */
function integer(value, field) {
    if (!Number.isSafeInteger(value))
        throw new Error(`phone_act: ${field} must be a safe integer`);
    return value;
}
/** Require a positive safe integer. */
function positiveInteger(value, field) {
    const number = integer(value, field);
    if (number < 1)
        throw new Error(`phone_act: ${field} must be positive`);
    return number;
}
/** Require a bounded positive safe integer. */
function boundedPositiveInteger(value, field, maximum) {
    const number = positiveInteger(value, field);
    if (number > maximum)
        throw new Error(`phone_act: ${field} must be at most ${maximum}`);
    return number;
}
/** Require a string and optionally permit an empty value for text entry. */
function nonEmptyString(value, field, requireContent = true) {
    if (typeof value !== 'string')
        throw new Error(`phone_act: ${field} must be a string`);
    if (requireContent && value.trim().length === 0)
        throw new Error(`phone_act: ${field} must be non-empty`);
    return value;
}
/** Narrow a validated key to the shared closed vocabulary. */
function phoneKey(value) {
    if (typeof value !== 'string' || !PHONE_KEYS.includes(value)) {
        throw new Error(`phone_act: unknown key ${JSON.stringify(value)}`);
    }
    return value;
}
//# sourceMappingURL=schema.js.map