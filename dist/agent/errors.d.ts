export type AgentErrorKind = "limit" | "expired" | "disabled" | "not-allowed" | "stale-nonce" | "relayer-signature" | "invalid-input" | "chain";
/** A plain-English error from the agent module, with the chain code behind it when there is one. */
export declare class AgentError extends Error {
    readonly kind: AgentErrorKind;
    readonly code?: number;
    readonly codespace?: string;
    /** For a daily-limit refusal: what the rule still allows today, in uqor. */
    readonly leftTodayUqor?: bigint;
    constructor(message: string, options: {
        kind: AgentErrorKind;
        code?: number;
        codespace?: string;
        leftTodayUqor?: bigint;
        cause?: unknown;
    });
}
/** Formats uqor as QOR (1 QOR = 1,000,000 uqor). */
export declare function formatQor(uqor: bigint): string;
/**
 * Turns a chain refusal into an {@link AgentError}: by `codespace` and `code` when the chain gave them,
 * otherwise by the registered text at the end of the reason (code-0 refusals carry only a reason).
 */
export declare function agentErrorFrom(input: {
    code?: number;
    codespace?: string;
    reason?: string;
    cause?: unknown;
}): AgentError;
/** Maps anything a signer or the SDK throws to an {@link AgentError}. */
export declare function toAgentError(err: unknown): AgentError;
//# sourceMappingURL=errors.d.ts.map