import { type RecipientCard } from "@qorechain/qoreseal";
import { type FetchLike } from "@qorechain/qoreseal/network";
import { type SealKeyFile } from "./keyFile.js";
/** What a person sees when an envelope does not open with their key file. */
export declare const NOT_FOR_YOU_MESSAGE = "This file was changed or isn't for you.";
/** What a person sees when the input is not a sealed file at all. */
export declare const NOT_SEALED_MESSAGE = "This is not a sealed file.";
export interface SealToInput {
    /** REST endpoint, for example `https://api-testnet.qore.host`. */
    rest: string;
    chainId: string;
    /** `<app>/v<n>`; the same string must be given to {@link openWithKeyFile}. */
    purpose: string;
    /** Each recipient's account and its published card (see `findCard`). */
    recipients: readonly {
        address: string;
        card: RecipientCard;
    }[];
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
/**
 * Seals `plaintext` to each recipient in hybrid mode (ML-KEM-1024 + X25519). Every recipient's
 * ML-KEM key is read from the chain and its card is checked against the keys registered there
 * (`sealToAddresses`); a card that does not match is refused with `CARD_INVALID`.
 */
export declare function sealTo(input: SealToInput): Promise<Uint8Array>;
/** Opens an envelope with a key file. A changed envelope, or one sealed to someone else, is refused. */
export declare function openWithKeyFile(input: OpenWithKeyFileInput): Uint8Array;
//# sourceMappingURL=sealOpen.d.ts.map