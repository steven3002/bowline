import { type AuthenticatorExecutionResult, type FetchLike } from "@qorechain/sdk";
import { AgentError } from "./errors.js";
/** A message as the SDK builds it (`{ typeUrl, value }`). */
export interface ChainMessage {
    typeUrl: string;
    value: unknown;
}
export interface ChainEvent {
    type: string;
    attributes: ReadonlyArray<{
        key: string;
        value: string;
    }>;
}
/**
 * A delivered transaction: a broadcast result (`msgResponses` as protobuf bytes) or the REST
 * `tx_response` (`data` as hex), each with its `events`.
 */
export interface DeliveredTx {
    transactionHash?: string;
    txhash?: string;
    code: number;
    codespace?: string;
    rawLog?: string;
    raw_log?: string;
    events?: readonly ChainEvent[];
    msgResponses?: ReadonlyArray<{
        typeUrl: string;
        value: Uint8Array;
    }>;
    data?: string;
}
export interface ExecutionOutcome {
    txHash: string;
    /** True only when every agent execution in the transaction succeeded. */
    success: boolean;
    /** Plain-English reason for a refusal; empty on success. */
    reason: string;
    /** The chain's own reason for a refusal; empty on success. */
    chainReason: string;
    error?: AgentError;
    executions: AuthenticatorExecutionResult[];
}
/** Decodes the `msg_responses` of a REST `tx_response.data` (hex `TxMsgData`). */
export declare function msgResponsesFromData(dataHex: string): Array<{
    typeUrl: string;
    value: Uint8Array;
}>;
/**
 * Reads the outcome of the agent executions in a delivered transaction. A code-0 transaction whose
 * execution reports `success=false` is a refusal, never a success.
 */
export declare function parseExecution(tx: DeliveredTx, messages?: readonly ChainMessage[]): ExecutionOutcome;
export interface ReadExecutionInput {
    rest: string;
    txHash: string;
    messages?: readonly ChainMessage[];
    /** How many times to ask before giving up (default 15), and how long to wait between (default 2,000 ms). */
    attempts?: number;
    intervalMs?: number;
    fetch?: FetchLike;
}
/** Fetches a transaction from REST (`/cosmos/tx/v1beta1/txs/{hash}`) and reads its agent executions. */
export declare function readExecution(input: ReadExecutionInput): Promise<ExecutionOutcome>;
//# sourceMappingURL=result.d.ts.map