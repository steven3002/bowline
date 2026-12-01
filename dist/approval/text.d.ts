/** Maximum UTF-8 byte length QoreX `signArbitrary` accepts. */
export declare const MAX_APPROVAL_TEXT_BYTES = 4096;
/** Reserved prefix that arbitrary signed texts must never begin with. */
export declare const RESERVED_SIGNING_PREFIX = "qorechain-";
/** Default QoreChain testnet EVM chain identifier used in approval texts. */
export declare const DEFAULT_APPROVAL_EVM_CHAIN_ID = "9800";
/** Explicitly typed field accepted by {@link approvalText}. */
export type TypedApprovalField = {
    kind: "address";
    value: string;
} | {
    kind: "uint256";
    value: bigint | number | string;
} | {
    kind: "bytes32";
    value: string;
} | {
    kind: "string";
    value: string;
};
/** Field value accepted by {@link approvalText}. */
export type ApprovalField = string | number | bigint | TypedApprovalField;
/** Options for {@link approvalText}. */
export interface ApprovalTextOptions {
    /** EVM chain id placed in the third slot (default `"9800"`). */
    evmChainId?: string | number | bigint;
}
/**
 * Formats a single approval-text field to match Solidity's `PQText` output byte for byte.
 */
export declare function formatApprovalField(field: ApprovalField): string;
/**
 * Validates that a text obeys QoreX and `PQApproval` limits: 1 to 4,096 UTF-8 bytes
 * and never starting with `"qorechain-"`.
 */
export declare function assertValidApprovalText(text: string): Uint8Array;
/**
 * Builds a pipe-delimited approval text `[appVersion, action, chainId, ...fields]`
 * identical byte for byte to `PQText` on chain.
 */
export declare function approvalText(appVersion: string, action: string, fields?: readonly ApprovalField[], options?: ApprovalTextOptions): string;
//# sourceMappingURL=text.d.ts.map