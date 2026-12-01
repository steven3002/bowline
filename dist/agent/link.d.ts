import { type AuthenticatorWallet, type FetchLike } from "@qorechain/sdk";
import type { ChainMessage, DeliveredTx } from "./result.js";
/** The longest link the chain accepts: 30 days, measured from the block time of the link. */
export declare const MAX_LINK_TTL_SECONDS = 2592000;
/** A caller's account signer: signs `messages` with the account's keys and broadcasts them. */
export interface AgentTxSigner {
    /** The account's `qor1…` address. */
    readonly address: string;
    /** Resolves with the delivered transaction, or rejects when the chain refuses it. */
    signAndBroadcast(messages: readonly ChainMessage[], memo?: string): Promise<DeliveredTx>;
}
export interface AgentRule {
    /** The contract the agent may call. */
    contract: string;
    /** The function selectors it may call there, each `0x` + 8 hex digits. */
    selectors: readonly string[];
    perTxUqor: bigint | number | string;
    dailyUqor: bigint | number | string;
    /** Unix seconds; at most {@link MAX_LINK_TTL_SECONDS} from now. */
    expiryUnix: number | bigint;
    /** Only `["evm"]` is accepted. */
    permissions?: readonly string[];
    /** A disabled rule is no limit, so only `true` is accepted. */
    enabled?: boolean;
    ruleId?: string;
    label?: string;
    /** Current Unix seconds; defaults to the clock. */
    nowUnix?: number;
}
/** Checks a rule the way {@link linkAgent} does and returns its `allowedEvmCalls` and limits. */
export declare function checkAgentRule(rule: AgentRule): {
    allowedEvmCalls: string[];
    perTx: bigint;
    daily: bigint;
    expiryUnix: bigint;
};
export interface LinkAgentInput extends AgentRule {
    rest: string;
    chainId: string;
    /** The owner's own hybrid signer; the link is one transaction signed by it. */
    owner: AgentTxSigner;
    /** The agent's ed25519 key; it signs only the possession proof here. */
    agentKey: AuthenticatorWallet;
    memo?: string;
    fetch?: FetchLike;
}
export interface LinkAgentResult {
    txHash: string;
    expiryUnix: bigint;
    allowedEvmCalls: string[];
}
/** Stops unless `x/abstractaccount` is enabled on the network (`/qorechain/abstractaccount/v1/config`). */
export declare function assertAgentsEnabled(rest: string, fetchImpl?: FetchLike): Promise<void>;
/**
 * Links the agent's ed25519 key to the owner's account for `evm` with a bounding spending rule:
 * `[MsgUpdateSpendingRules, MsgRegisterAuthenticator]` in one owner-signed transaction. The rule
 * replaces every rule the account had.
 */
export declare function linkAgent(input: LinkAgentInput): Promise<LinkAgentResult>;
//# sourceMappingURL=link.d.ts.map