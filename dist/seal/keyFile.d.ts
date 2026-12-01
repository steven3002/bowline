import { type SealKeyPair } from "@qorechain/qoreseal";
export declare const SEAL_KEY_FILE_KIND = "bowline-seal-key";
export declare const SEAL_KEY_FILE_VERSION = 1;
/** The largest key index QoreSeal derives from a mnemonic (2^31 - 1). */
export declare const MAX_SEAL_KEY_INDEX = 2147483647;
/**
 * One account's encryption seed. It stays on the user's device: whoever holds it can open
 * everything sealed to the account's current key. It never holds a mnemonic.
 */
export interface SealKeyFile {
    kind: typeof SEAL_KEY_FILE_KIND;
    version: typeof SEAL_KEY_FILE_VERSION;
    /** The account's `qor1…` address. */
    address: string;
    chainId: string;
    /** The index given to `sealSeedFromMnemonic`; the same mnemonic and index make the file again. */
    index: number;
    /** The 32-byte seed, as 64 lowercase hex characters. */
    seed: string;
}
/** `<address>.sealkey.json`, the name a key file is saved under. */
export declare function sealKeyFileName(address: string): string;
/** Builds a key file from a 32-byte seed. `address` may be given in `qor1` or `0x` form. */
export declare function sealKeyFileFromSeed(input: {
    address: string;
    chainId: string;
    index: number;
    seed: Uint8Array;
}): SealKeyFile;
/** Makes the key file again from the account's mnemonic (`sealSeedFromMnemonic({ mnemonic, index })`). */
export declare function sealKeyFileFromMnemonic(input: {
    mnemonic: string;
    address: string;
    chainId: string;
    index: number;
}): SealKeyFile;
/** The JSON text written to disk. */
export declare function sealKeyFileText(file: SealKeyFile): string;
/**
 * Reads and checks a key file (its JSON text or the parsed object). Refuses unknown fields, so a
 * file carrying anything else, such as a mnemonic, is never accepted. With `expect`, also checks
 * that it belongs to that account and chain.
 */
export declare function parseSealKeyFile(input: string | object, expect?: {
    address?: string;
    chainId?: string;
}): SealKeyFile;
/** The ML-KEM-1024 and X25519 key pairs the key file's seed gives (`sealKeysFromSeed`). */
export declare function keysFromKeyFile(file: SealKeyFile | string): SealKeyPair;
//# sourceMappingURL=keyFile.d.ts.map