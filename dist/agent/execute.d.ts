import { type AuthenticatorWallet, type FetchLike } from "@qorechain/sdk";
import type { AgentTxSigner } from "./link.js";
import { type ExecutionOutcome } from "./result.js";
export interface ExecuteAsAgentInput {
    rest: string;
    chainId: string;
    /** The owner's `qor1…` account the agent spends from. */
    owner: string;
    /** The linked ed25519 agent key; it signs the request. */
    agentKey: AuthenticatorWallet;
    /** The agent's own account; it signs the transaction and pays the fee. */
    relayer: AgentTxSigner;
    /** The contract to call. */
    to: string;
    /** Native value in wei (18 decimals; 1 uqor = 10^12 wei). */
    valueWei?: bigint | string;
    /** ABI-encoded call data. */
    data: `0x${string}` | Uint8Array;
    /** The EVM gas limit, bound into the signed request. */
    gasLimit: number | bigint;
    memo?: string;
    fetch?: FetchLike;
}
export interface ExecuteAsAgentResult extends ExecutionOutcome {
    /** The linked key's nonce the request was signed with. */
    nonce: bigint;
}
/**
 * Calls a contract from the owner's account as the linked agent: the agent key signs the v2 request
 * (which binds the gas limit) with the key's own nonce, and the relayer signs, pays and broadcasts it.
 *
 * A refusal by the agent's rule comes back as `success: false` with a reason, not as an exception.
 * A transaction the chain rejects outright throws an `AgentError`; a stale nonce is re-read and
 * retried once.
 */
export declare function executeAsAgent(input: ExecuteAsAgentInput): Promise<ExecuteAsAgentResult>;
//# sourceMappingURL=execute.d.ts.map