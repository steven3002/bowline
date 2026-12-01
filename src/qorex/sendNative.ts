import type { NativeMessage } from "../native/messages.js";
import type { QorexNativeProvider } from "./detect.js";
import { QorexError, formatNativeBroadcastError, mapQorexError } from "./errors.js";

/** Maximum UTF-8 byte length allowed for a QoreX native transaction memo. */
export const MAX_NATIVE_MEMO_BYTES = 256;

/** Maximum number of messages accepted in a single QoreX `signAndBroadcast` call. */
export const MAX_NATIVE_MESSAGES = 32;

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

const textEncoder = new TextEncoder();

/**
 * Broadcasts one or more protobuf messages through `window.qorex.native.signAndBroadcast`
 * with memo-size checks and plain-English error mapping.
 */
export async function sendNative(args: SendNativeArgs): Promise<SendNativeResult> {
  if (args.messages.length === 0 || args.messages.length > MAX_NATIVE_MESSAGES) {
    throw new QorexError(`Send between 1 and ${MAX_NATIVE_MESSAGES} messages per transaction.`);
  }

  const memo = args.memo ?? "";
  const memoBytes = textEncoder.encode(memo);
  if (memoBytes.length > MAX_NATIVE_MEMO_BYTES) {
    throw new QorexError(`Transaction memo must be at most ${MAX_NATIVE_MEMO_BYTES} UTF-8 bytes (got ${memoBytes.length}).`);
  }

  const provider =
    args.native ??
    (typeof globalThis !== "undefined"
      ? (globalThis as unknown as { qorex?: { native?: QorexNativeProvider } }).qorex?.native
      : undefined);

  if (!provider || typeof provider.signAndBroadcast !== "function") {
    throw new QorexError("QoreX is not installed or does not support signAndBroadcast.");
  }

  let res: { txHash: string; code: number; height?: number | string; rawLog?: string };
  try {
    res = await provider.signAndBroadcast({
      chainId: args.chainId,
      messages: args.messages,
      memo,
      gasLimit: args.gasLimit,
    });
  } catch (error) {
    throw mapQorexError(error);
  }

  if (res.code !== 0) {
    throw formatNativeBroadcastError(res.code, res.rawLog);
  }

  return {
    txHash: res.txHash,
    code: res.code,
    height: res.height,
  };
}
