import { bank, gov, qorechainRegistry } from "@qorechain/sdk";
/** Cosmos SDK v0.53 gov v1 vote options. */
export const VoteOption = {
    YES: 1,
    ABSTAIN: 2,
    NO: 3,
    NO_WITH_VETO: 4,
};
let cachedRegistry;
function getRegistry() {
    if (!cachedRegistry) {
        cachedRegistry = qorechainRegistry();
    }
    return cachedRegistry;
}
function toPositiveAmount(amountUqor, label) {
    const val = typeof amountUqor === "bigint" ? amountUqor : BigInt(amountUqor);
    if (val <= 0n) {
        throw new Error(`${label} must be greater than zero uqor.`);
    }
    return val.toString(10);
}
/**
 * Encodes a `/cosmos.bank.v1beta1.MsgSend` transferring `amountUqor` uqor (`1 QOR = 1,000,000 uqor`).
 */
export function send(from, to, amountUqor) {
    const encodeObj = bank.send({
        fromAddress: from,
        toAddress: to,
        amount: [{ denom: "uqor", amount: toPositiveAmount(amountUqor, "amountUqor") }],
    });
    return {
        typeUrl: encodeObj.typeUrl,
        value: getRegistry().encode(encodeObj),
    };
}
/**
 * Encodes a `/cosmos.gov.v1.MsgVote` for `proposalId` with `option` (1 yes, 2 abstain, 3 no, 4 no with veto).
 */
export function vote(proposalId, voter, option, metadata = "") {
    if (option !== 1 && option !== 2 && option !== 3 && option !== 4) {
        throw new Error(`Invalid gov vote option ${String(option)}; expected 1, 2, 3 or 4.`);
    }
    const encodeObj = gov.vote({
        proposalId: BigInt(proposalId),
        voter,
        option,
        metadata,
    });
    return {
        typeUrl: encodeObj.typeUrl,
        value: getRegistry().encode(encodeObj),
    };
}
/**
 * Encodes a `/cosmos.gov.v1.MsgSubmitProposal` text proposal (no execution messages) with `depositUqor` initial deposit.
 */
export function textProposal(proposer, title, summary, depositUqor, options) {
    const encodeObj = gov.submitProposal({
        messages: [],
        initialDeposit: [{ denom: "uqor", amount: toPositiveAmount(depositUqor, "depositUqor") }],
        proposer,
        metadata: options?.metadata ?? "",
        title,
        summary,
        expedited: options?.expedited ?? false,
    });
    return {
        typeUrl: encodeObj.typeUrl,
        value: getRegistry().encode(encodeObj),
    };
}
/**
 * Decodes an encoded native message back to its structured fields.
 */
export function decodeNativeMessage(message) {
    return getRegistry().decode(message);
}
//# sourceMappingURL=messages.js.map