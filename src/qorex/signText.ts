import { toHex, type Hex } from "viem";
import { nativeAddress } from "../address/convert.js";
import { assertValidApprovalText } from "../approval/text.js";
import { ML_DSA_87_SIGNATURE_LENGTH } from "../precompiles/addresses.js";
import type { QorexNativeProvider } from "./detect.js";
import { QorexError, mapQorexError } from "./errors.js";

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

function decodeBase64(input: string): Uint8Array {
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

function extractPqSignatureBase64(raw: unknown): string {
  if (!raw || typeof raw !== "object") {
    throw new QorexError("QoreX returned an unexpected signArbitrary response.");
  }
  const obj = raw as { pq?: { signature?: unknown } };
  const sig = obj.pq?.signature;
  if (typeof sig !== "string" || sig.length === 0) {
    throw new QorexError("QoreX response is missing the post-quantum signature (pq.signature).");
  }
  return sig;
}

/**
 * Extracts and validates the 4,627-byte ML-DSA-87 signature from a QoreX `signArbitrary` return object.
 */
export function parseSignArbitraryResult(text: string, raw: unknown): SignedTextResult {
  assertValidApprovalText(text);
  const b64 = extractPqSignatureBase64(raw);
  let pqSignature: Uint8Array;
  try {
    pqSignature = decodeBase64(b64);
  } catch (error) {
    if (error instanceof QorexError) throw error;
    throw new QorexError("QoreX returned a post-quantum signature that is not valid base64.", { cause: error });
  }
  if (pqSignature.length !== ML_DSA_87_SIGNATURE_LENGTH) {
    throw new QorexError(
      `Expected a ${ML_DSA_87_SIGNATURE_LENGTH}-byte ML-DSA-87 signature, got ${pqSignature.length} bytes.`,
    );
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
export async function signText(args: SignTextArgs): Promise<SignedTextResult> {
  assertValidApprovalText(args.text);
  const qor1Signer = nativeAddress(args.signer);
  const provider =
    args.native ??
    (typeof globalThis !== "undefined"
      ? (globalThis as unknown as { qorex?: { native?: QorexNativeProvider } }).qorex?.native
      : undefined);

  if (!provider || typeof provider.signArbitrary !== "function") {
    throw new QorexError("QoreX is not installed or does not support signArbitrary.");
  }

  let raw: unknown;
  try {
    raw = await provider.signArbitrary(args.chainId, qor1Signer, args.text);
  } catch (error) {
    throw mapQorexError(error);
  }

  return parseSignArbitraryResult(args.text, raw);
}
