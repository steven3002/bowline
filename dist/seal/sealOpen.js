import { QoreSealError, envelopeFromText, isQoreSealError, open, parseEnvelope, } from "@qorechain/qoreseal";
import { sealToAddresses } from "@qorechain/qoreseal/network";
import { keysFromKeyFile, parseSealKeyFile } from "./keyFile.js";
/** What a person sees when an envelope does not open with their key file. */
export const NOT_FOR_YOU_MESSAGE = "This file was changed or isn't for you.";
/** What a person sees when the input is not a sealed file at all. */
export const NOT_SEALED_MESSAGE = "This is not a sealed file.";
/** AES-256-GCM tag length at the end of the payload (QoreSeal v1, 128-bit tag). */
const TAG_LENGTH_BYTES = 16;
/** `<app>/v<n>`, for example `testamur/v1`: the purpose names the app, so its envelopes open only there. */
const PURPOSE_RE = /^[A-Za-z0-9._:-]{1,120}\/v[1-9][0-9]{0,3}$/;
function checkPurpose(purpose) {
    if (typeof purpose !== "string" || !PURPOSE_RE.test(purpose)) {
        throw new QoreSealError("INVALID_ARGUMENT", `The purpose must look like "<app>/v1"; got ${JSON.stringify(purpose)}.`);
    }
}
function checkMaxBytes(maxBytes) {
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
export async function sealTo(input) {
    checkPurpose(input.purpose);
    const max = checkMaxBytes(input.maxBytes);
    if (!(input.plaintext instanceof Uint8Array))
        throw new QoreSealError("INVALID_ARGUMENT", "plaintext must be a Uint8Array.");
    if (input.plaintext.length > max) {
        throw new QoreSealError("INVALID_ARGUMENT", `The file is ${input.plaintext.length} bytes; the limit is ${max} bytes.`);
    }
    if (input.recipients.length === 0)
        throw new QoreSealError("INVALID_ARGUMENT", "Choose at least one recipient.");
    for (const r of input.recipients) {
        if (!r.card)
            throw new QoreSealError("RECIPIENT_NEEDS_X25519", `No card was given for ${r.address}.`);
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
export function openWithKeyFile(input) {
    checkPurpose(input.purpose);
    const file = parseSealKeyFile(input.keyFile, { chainId: input.chainId });
    let envelope;
    try {
        envelope = typeof input.envelope === "string" ? envelopeFromText(input.envelope.trim()) : input.envelope;
        const parsed = parseEnvelope(envelope);
        if (input.maxBytes !== undefined && parsed.ciphertext.length - TAG_LENGTH_BYTES > checkMaxBytes(input.maxBytes)) {
            throw new QoreSealError("INVALID_ARGUMENT", `The sealed file is larger than the ${input.maxBytes}-byte limit.`);
        }
    }
    catch (err) {
        if (isQoreSealError(err, "INVALID_ARGUMENT"))
            throw err;
        const code = isQoreSealError(err) ? err.code : "MALFORMED_ENVELOPE";
        throw new QoreSealError(code, NOT_SEALED_MESSAGE, { cause: err.message });
    }
    try {
        return open({ chainId: input.chainId, purpose: input.purpose, envelope, keys: keysFromKeyFile(file) });
    }
    catch (err) {
        if (isQoreSealError(err, "DECRYPTION_FAILED") || isQoreSealError(err, "NOT_A_RECIPIENT")) {
            throw new QoreSealError(err.code, NOT_FOR_YOU_MESSAGE, { cause: err.message });
        }
        throw err;
    }
}
//# sourceMappingURL=sealOpen.js.map