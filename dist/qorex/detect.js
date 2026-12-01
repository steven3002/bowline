/**
 * Inspects `window.qorex.native` and its `capabilities` list, with the documented fallback
 * for QoreX app 1.2.0 where methods exist without a declared `capabilities` list.
 */
export function detectQorex(targetWindow) {
    const win = targetWindow ?? (typeof globalThis !== "undefined" ? globalThis : undefined);
    const native = win?.qorex?.native;
    if (!native) {
        return {
            present: false,
            canSignText: false,
            canSendNative: false,
            capabilities: [],
        };
    }
    const capabilities = Array.isArray(native.capabilities) ? [...native.capabilities] : [];
    const hasCapabilities = capabilities.length > 0;
    const canSignText = hasCapabilities
        ? capabilities.includes("signArbitrary")
        : typeof native.signArbitrary === "function";
    const canSendNative = hasCapabilities
        ? capabilities.includes("signAndBroadcast")
        : typeof native.signAndBroadcast === "function";
    return {
        present: true,
        canSignText,
        canSendNative,
        capabilities,
    };
}
//# sourceMappingURL=detect.js.map