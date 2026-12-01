import { toHex } from "viem";
import { nativeAddress } from "../address/convert.js";
import { assertValidApprovalText } from "../approval/text.js";
import { ML_DSA_87_SIGNATURE_LENGTH } from "../precompiles/addresses.js";
import { QorexError, mapQorexError } from "./errors.js";
function decodeBase64(input) {
    const clean = input.trim();
    if (clean.length === 0) {
        throw new QorexError("QoreX returned an empty post-quantum signature.");
    }
    if (typeof globalThis.atob === "function") {
        const binary = globalThis.atob(clean);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }
    throw new QorexError("Base64 decoding is unavailable in this runtime.");
}
function extractPqSignatureBase64(raw) {
    if (!raw || typeof raw !== "object") {
        throw new QorexError("QoreX returned an unexpected signArbitrary response.");
    }
    const obj = raw;
    const sig = obj.pq?.signature;
    if (typeof sig !== "string" || sig.length === 0) {
        throw new QorexError("QoreX response is missing the post-quantum signature (pq.signature).");
    }
    return sig;
}
/**
 * Extracts and validates the 4,627-byte ML-DSA-87 signature from a QoreX `signArbitrary` return object.
 */
export function parseSignArbitraryResult(text, raw) {
    assertValidApprovalText(text);
    const b64 = extractPqSignatureBase64(raw);
    let pqSignature;
    try {
        pqSignature = decodeBase64(b64);
    }
    catch (error) {
        if (error instanceof QorexError)
            throw error;
        throw new QorexError("QoreX returned a post-quantum signature that is not valid base64.", { cause: error });
    }
    if (pqSignature.length !== ML_DSA_87_SIGNATURE_LENGTH) {
        throw new QorexError(`Expected a ${ML_DSA_87_SIGNATURE_LENGTH}-byte ML-DSA-87 signature, got ${pqSignature.length} bytes.`);
    }
    return {
        text,
        pqSignature,
        pqSignatureHex: toHex(pqSignature),
        raw,
    };
}
/**
 * Requests an ML-DSA-87 + classical signature from `window.qorex.native.signArbitrary`,
 * validates the text limits and signature length, and maps wallet errors to plain English.
 */
export async function signText(args) {
    assertValidApprovalText(args.text);
    const qor1Signer = nativeAddress(args.signer);
    const provider = args.native ??
        (typeof globalThis !== "undefined"
            ? globalThis.qorex?.native
            : undefined);
    if (!provider || typeof provider.signArbitrary !== "function") {
        throw new QorexError("QoreX is not installed or does not support signArbitrary.");
    }
    let raw;
    try {
        raw = await provider.signArbitrary(args.chainId, qor1Signer, args.text);
    }
    catch (error) {
        throw mapQorexError(error);
    }
    return parseSignArbitraryResult(args.text, raw);
}
//# sourceMappingURL=signText.js.map