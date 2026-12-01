import type { MessageSignature } from "@qorechain/qoresign";
type Fetch = (url: string) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
}>;
/** The shape of `verifyMessageWithChain` from `@qorechain/qoresign/network`; tests pass a double. */
export type ChainVerifier = (opts: {
    rest: string;
    chainId: string;
    signer: string;
    data: string;
    signature: MessageSignature;
    requirePq?: boolean;
    fetch?: Fetch;
}) => Promise<{
    possessionProven: boolean;
}>;
export interface CheckInstructionInput {
    rest: string;
    /** The Cosmos chain id the text was signed for, e.g. `qorechain-diana`. */
    chainId: string;
    /** The signer's `qor1…` or `0x` address. */
    signer: string;
    /** The signed text, built as `approvalText` builds it: `app|action|9800|…fields`. */
    text: string;
    signature: MessageSignature;
    /** The first field, e.g. `myapp-v1`. */
    app: string;
    /** The second field. */
    action: string;
    /** Position of the Unix-seconds expiry among the fields; defaults to the last one. */
    expiryIndex?: number;
    /** Current Unix seconds; defaults to the clock. */
    nowUnix?: number;
    fetch?: Fetch;
    verify?: ChainVerifier;
}
export interface CheckedInstruction {
    /** The signer's `qor1…` address. */
    signer: string;
    app: string;
    action: string;
    /** Every field after the EVM chain id, the expiry included. */
    fields: string[];
    expiryUnix: bigint;
}
/**
 * Checks a signed instruction: both signature layers against the signer's registered ML-DSA-87 key
 * (whose possession must be proven), then the app, the action, chain id 9800 and an expiry in the
 * future. Checking that its nonce is unused is the caller's job.
 */
export declare function checkInstruction(input: CheckInstructionInput): Promise<CheckedInstruction>;
export {};
//# sourceMappingURL=instruction.d.ts.map