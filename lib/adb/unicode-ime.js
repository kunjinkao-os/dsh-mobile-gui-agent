/** Supported opt-in Android input-method helpers for Unicode text entry. */
/** ADB Keyboard component and broadcast protocol details. */
export const ADB_KEYBOARD = {
    component: 'com.android.adbkeyboard/.AdbIME',
    packageName: 'com.android.adbkeyboard',
    inputAction: 'ADB_INPUT_B64',
    clearAction: 'ADB_CLEAR_TEXT',
};
/**
 * Classify ADB Keyboard readiness from Android package and secure-setting output.
 * @param installed - Output from `ime list -s`.
 * @param enabled - Value of `enabled_input_methods`.
 * @param selected - Value of `default_input_method`.
 * @returns The first missing prerequisite, or `ready`.
 */
export function adbKeyboardAvailability(installed, enabled, selected) {
    if (!containsComponent(installed, ADB_KEYBOARD.component))
        return 'not-installed';
    if (!containsComponent(enabled, ADB_KEYBOARD.component))
        return 'not-enabled';
    return containsComponent(selected, ADB_KEYBOARD.component) ? 'ready' : 'not-selected';
}
/** Extract the first exact Android input-method component from secure settings output. */
export function selectedInputMethod(output) {
    return output.match(/[A-Za-z0-9._]+\/(?:\.[A-Za-z0-9.$_]+|[A-Za-z0-9.$_]+)/u)?.[0];
}
/** Whether an Android component spelling identifies the supported helper. */
export function isAdbKeyboardComponent(component) {
    return normalizeComponent(component) === normalizeComponent(ADB_KEYBOARD.component);
}
/** Normalize short Android component syntax before exact comparison. */
function containsComponent(output, expected) {
    const normalizedExpected = normalizeComponent(expected);
    const components = output.match(/[A-Za-z0-9._]+\/(?:\.[A-Za-z0-9.$_]+|[A-Za-z0-9.$_]+)/gu) ?? [];
    return components.some(component => normalizeComponent(component) === normalizedExpected);
}
/** Expand `package/.Class` to the full component spelling. */
function normalizeComponent(component) {
    const slash = component.indexOf('/');
    const packageName = component.slice(0, slash);
    const className = component.slice(slash + 1);
    return `${packageName}/${className.startsWith('.') ? packageName + className : className}`;
}
//# sourceMappingURL=unicode-ime.js.map