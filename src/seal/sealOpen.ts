import {
  QoreSealError,
  envelopeFromText,
  isQoreSealError,
  open,
  parseEnvelope,
  type RecipientCard,
} from "@qorechain/qoreseal";
import { sealToAddresses, type FetchLike } from "@qorechain/qoreseal/network";
import { keysFromKeyFile, parseSealKeyFile, type SealKeyFile } from "./keyFile.js";

/** What a person sees when an envelope does not open with their key file. */
export const NOT_FOR_YOU_MESSAGE = "This file was changed or isn't for you.";
/** What a person sees when the input is not a sealed file at all. */
export const NOT_SEALED_MESSAGE = "This is not a sealed file.";

/** AES-256-GCM tag length at the end of the payload (QoreSeal v1, 128-bit tag). */
const TAG_LENGTH_BYTES = 16;

/** `<app>/v<n>`, for example `testamur/v1`: the purpose names the app, so its envelopes open only there. */
const PURPOSE_RE = /^[A-Za-z0-9._:-]{1,120}\/v[1-9][0-9]{0,3}$/;

export interface SealToInput {
  /** REST endpoint, for example `https://api-testnet.qore.host`. */
  rest: string;
  chainId: string;
  /** `<app>/v<n>`; the same string must be given to {@link openWithKeyFile}. */
  purpose: string;
  /** Each recipient's account and its published card (see `findCard`). */
  recipients: readonly { address: string; card: RecipientCard }[];
  plaintext: Uint8Array;
  /** The largest plaintext the app allows, in bytes. */
  maxBytes: number;
  fetch?: FetchLike;
}

export interface OpenWithKeyFileInput {
  chainId: string;
  purpose: string;
  /** The binary envelope, or its `qoreseal:` text form. */
  envelope: Uint8Array | string;
  /** The key file, as parsed JSON or as its text. */
  keyFile: SealKeyFile | string;
  /** When given, an envelope holding more than this many plaintext bytes is refused before decryption. */
  maxBytes?: number;
}

function checkPurpose(purpose: string): void {
  if (typeof purpose !== "string" || !PURPOSE_RE.test(purpose)) {
    throw new QoreSealError("INVALID_ARGUMENT", `The purpose must look like "<app>/v1"; got ${JSON.stringify(purpose)}.`);
  }
}

function checkMaxBytes(maxBytes: unknown): number {
  if (typeof maxBytes !== "number" || !Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new QoreSealError("INVALID_ARGUMENT", "maxBytes must be a whole number of bytes above zero.");
  }
  return maxBytes;
}

/**
 * Seals `plaintext` to each recipient in hybrid mode (ML-KEM-1024 + X25519). Every recipient's
 * ML-KEM key is read from the chain and its card is checked against the keys registered there
 * (`sealToAddresses`); a card that does not match is refused with `CARD_INVALID`.
 */
export async function sealTo(input: SealToInput): Promise<Uint8Array> {
  checkPurpose(input.purpose);
  const max = checkMaxBytes(input.maxBytes);
  if (!(input.plaintext instanceof Uint8Array)) throw new QoreSealError("INVALID_ARGUMENT", "plaintext must be a Uint8Array.");
  if (input.plaintext.length > max) {
    throw new QoreSealError("INVALID_ARGUMENT", `The file is ${input.plaintext.length} bytes; the limit is ${max} bytes.`);
  }
  if (input.recipients.length === 0) throw new QoreSealError("INVALID_ARGUMENT", "Choose at least one recipient.");
  for (const r of input.recipients) {
    if (!r.card) throw new QoreSealError("RECIPIENT_NEEDS_X25519", `No card was given for ${r.address}.`);
  }
  return sealToAddresses({
    rest: input.rest,
    fetch: input.fetch,
    chainId: input.chainId,
    purpose: input.purpose,
    mode: "hybrid",
    plaintext: input.plaintext,
    recipients: input.recipients.map((r) => ({ address: r.address, card: r.card })),
  });
}

/** Opens an envelope with a key file. A changed envelope, or one sealed to someone else, is refused. */
export function openWithKeyFile(input: OpenWithKeyFileInput): Uint8Array {
  checkPurpose(input.purpose);
  const file = parseSealKeyFile(input.keyFile, { chainId: input.chainId });
  let envelope: Uint8Array;
  try {
    envelope = typeof input.envelope === "string" ? envelopeFromText(input.envelope.trim()) : input.envelope;
    const parsed = parseEnvelope(envelope);
    if (input.maxBytes !== undefined && parsed.ciphertext.length - TAG_LENGTH_BYTES > checkMaxBytes(input.maxBytes)) {
      throw new QoreSealError("INVALID_ARGUMENT", `The sealed file is larger than the ${input.maxBytes}-byte limit.`);
    }
  } catch (err) {
    if (isQoreSealError(err, "INVALID_ARGUMENT")) throw err;
    const code = isQoreSealError(err) ? err.code : "MALFORMED_ENVELOPE";
    throw new QoreSealError(code, NOT_SEALED_MESSAGE, { cause: (err as Error).message });
  }
  try {
    return open({ chainId: input.chainId, purpose: input.purpose, envelope, keys: keysFromKeyFile(file) });
  } catch (err) {
    if (isQoreSealError(err, "DECRYPTION_FAILED") || isQoreSealError(err, "NOT_A_RECIPIENT")) {
      throw new QoreSealError(err.code, NOT_FOR_YOU_MESSAGE, { cause: err.message });
    }
    throw err;
  }
}
