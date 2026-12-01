import { type Hex } from "viem";
import type { QorexNativeProvider } from "./detect.js";
/** Result returned by {@link signText} and {@link parseSignArbitraryResult}. */
export interface SignedTextResult {
    text: string;
    pqSignature: Uint8Array;
    pqSignatureHex: Hex;
    raw: unknown;
}
/** Arguments for {@link signText}. */
export interface SignTextArgs {
    /** Cosmos chain identifier matching QoreX's active network (for example `"qorechain-diana"`). */
    chainId: string;
    /** Signer address in either `qor1...` or `0x...` form. */
    signer: string;
    /** Approval text to sign (1 to 4,096 UTF-8 bytes; must not start with `"qorechain-"`). */
    text: string;
    /** Optional QoreX native provider override (defaults to `window.qorex.native`). */
    native?: QorexNativeProvider;
}
/**
 * Extracts and validates the 4,627-byte ML-DSA-87 signature from a QoreX `signArbitrary` return object.
 */
export declare function parseSignArbitraryResult(text: string, raw: unknown): SignedTextResult;
/**
 * Requests an ML-DSA-87 + classical signature from `window.qorex.native.signArbitrary`,
 * validates the text limits and signature length, and maps wallet errors to plain English.
 */
export declare function signText(args: SignTextArgs): Promise<SignedTextResult>;
//# sourceMappingURL=signText.d.ts.map