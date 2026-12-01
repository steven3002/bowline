import { type RecipientCard } from "@qorechain/qoreseal";
import { type FetchLike } from "@qorechain/qoresign/network";
import { type EthBroadcaster } from "@qorechain/sdk";
import { type SealKeyFile } from "./keyFile.js";
/**
 * Gas limits for the two registrations: about 2x the gas each used on qorechain-diana in the seal
 * bench (ML-DSA-87 key 297,140 and 298,433; ML-KEM-1024 key 267,675 and 269,057).
 */
export declare const DEFAULT_REGISTER_GAS: {
    readonly pqcKey: 600000;
    readonly kemKey: 550000;
};
/** The SDK's default gas price, in uqor per unit of gas. */
export declare const DEFAULT_GAS_PRICE_UQOR = 0.15;
export interface RegisterSealKeyInput {
    /** The account's BIP-39 mnemonic. It is used in memory only and never returned or stored. */
    mnemonic: string;
    /** HD index of the account (`m/44'/60'/0'/0/<index>`, as QoreX derives it). Default 0. */
    accountIndex?: number;
    /** Seal key index given to `sealSeedFromMnemonic`. Defaults to `accountIndex`; pick a new one to rotate. */
    sealIndex?: number;
    /** The address QoreX shows for this mnemonic (`qor1` or `0x`); registration stops if it differs. */
    expectedAddress?: string;
    chainId: string;
    rest: string;
    /** Broadcasts a signed transaction and waits for it, for example `await StargateClient.connect(rpc)`. */
    transport: EthBroadcaster;
    /** Card date; defaults to now. */
    issuedAt?: Date | string;
    gas?: {
        pqcKey?: number;
        kemKey?: number;
    };
    gasPriceUqor?: number;
    fetch?: FetchLike;
}
export interface RegisterSealKeyResult {
    /** The account's `qor1…` and `0x` forms. */
    address: string;
    evmAddress: string;
    card: RecipientCard;
    keyFile: SealKeyFile;
    /** The ML-KEM registration; `undefined` when the same key was already registered. */
    kemTxHash?: string;
    /** The ML-DSA-87 registration; `undefined` when the key was already registered. */
    pqcTxHash?: string;
}
/** A registration transaction the chain refused, with its plain-English reason. */
export declare class SealRegistrationError extends Error {
    readonly step: "pqc-key" | "kem-key";
    readonly code?: number;
    readonly codespace?: string;
    readonly txHash?: string;
    constructor(step: "pqc-key" | "kem-key", message: string, details?: {
        code?: number;
        codespace?: string;
        txHash?: string;
    });
}
/**
 * Registers the account's ML-KEM-1024 key and signs its recipient card (Node only):
 * 1. derives the account from the mnemonic as QoreX does and checks `expectedAddress`;
 * 2. registers the ML-DSA-87 key with its proof of possession, if the account has none;
 * 3. registers the ML-KEM-1024 key in a hybrid-signed transaction, unless it is already the registered one;
 * 4. signs the card with both signing keys and checks it against the keys now on chain.
 */
export declare function registerSealKey(input: RegisterSealKeyInput): Promise<RegisterSealKeyResult>;
//# sourceMappingURL=register.d.ts.map