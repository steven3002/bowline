/** Encoded protobuf native message ready for `window.qorex.native.signAndBroadcast`. */
export interface NativeMessage {
    typeUrl: string;
    value: Uint8Array;
}
/** Cosmos SDK v0.53 gov v1 vote options. */
export declare const VoteOption: {
    readonly YES: 1;
    readonly ABSTAIN: 2;
    readonly NO: 3;
    readonly NO_WITH_VETO: 4;
};
/** Numeric gov v1 vote option (`1` yes, `2` abstain, `3` no, `4` no with veto). */
export type VoteOptionValue = (typeof VoteOption)[keyof typeof VoteOption];
/** Optional fields for {@link textProposal}. */
export interface TextProposalOptions {
    metadata?: string;
    expedited?: boolean;
}
/**
 * Encodes a `/cosmos.bank.v1beta1.MsgSend` transferring `amountUqor` uqor (`1 QOR = 1,000,000 uqor`).
 */
export declare function send(from: string, to: string, amountUqor: bigint | number | string): NativeMessage;
/**
 * Encodes a `/cosmos.gov.v1.MsgVote` for `proposalId` with `option` (1 yes, 2 abstain, 3 no, 4 no with veto).
 */
export declare function vote(proposalId: bigint | number | string, voter: string, option: VoteOptionValue, metadata?: string): NativeMessage;
/**
 * Encodes a `/cosmos.gov.v1.MsgSubmitProposal` text proposal (no execution messages) with `depositUqor` initial deposit.
 */
export declare function textProposal(proposer: string, title: string, summary: string, depositUqor: bigint | number | string, options?: TextProposalOptions): NativeMessage;
/**
 * Decodes an encoded native message back to its structured fields.
 */
export declare function decodeNativeMessage(message: NativeMessage): Record<string, unknown>;
//# sourceMappingURL=messages.d.ts.map