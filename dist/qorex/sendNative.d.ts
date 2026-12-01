import type { NativeMessage } from "../native/messages.js";
import type { QorexNativeProvider } from "./detect.js";
/** Maximum UTF-8 byte length allowed for a QoreX native transaction memo. */
export declare const MAX_NATIVE_MEMO_BYTES = 256;
/** Maximum number of messages accepted in a single QoreX `signAndBroadcast` call. */
export declare const MAX_NATIVE_MESSAGES = 32;
/** Arguments for {@link sendNative}. */
export interface SendNativeArgs {
    /** Cosmos chain identifier matching QoreX's active network (for example `"qorechain-diana"`). */
    chainId: string;
    /** One to 32 protobuf-encoded messages (`{ typeUrl, value }`). */
    messages: readonly NativeMessage[];
    /** Optional transaction memo (at most 256 UTF-8 bytes). */
    memo?: string;
    /** Optional gas limit passed to QoreX. */
    gasLimit?: number;
    /** Optional QoreX native provider override (defaults to `window.qorex.native`). */
    native?: QorexNativeProvider;
}
/** Result returned by {@link sendNative}. */
export interface SendNativeResult {
    txHash: string;
    code: number;
    height?: number | string;
}
/**
 * Broadcasts one or more protobuf messages through `window.qorex.native.signAndBroadcast`
 * with memo-size checks and plain-English error mapping.
 */
export declare function sendNative(args: SendNativeArgs): Promise<SendNativeResult>;
//# sourceMappingURL=sendNative.d.ts.map