import { fetchEvmWindow, type FetchLike } from "@qorechain/sdk";
import type { AgentTxSigner } from "./link.js";
/** Chain bounds of `MsgOpenEVMWindow`. */
export declare const MAX_WINDOW_BLOCKS = 17280;
export declare const MAX_WINDOW_TXS = 1000;
export declare const MAX_WINDOW_TARGETS = 16;
export type AgentWindow = Awaited<ReturnType<typeof fetchEvmWindow>>;
export type RenewalReason = "missing" | "expired" | "targets-changed" | "few-blocks" | "few-txs" | "little-value";
/** Renew when what is left of the window falls below these. */
export interface RenewalThresholds {
    minBlocks: bigint | number;
    minTxs: bigint | number;
    /** uqor; the window counts each transaction's value plus its maximum fee. */
    minValueUqor: bigint | number | string;
}
export declare const DEFAULT_RENEWAL_THRESHOLDS: RenewalThresholds;
/** Checks a window's targets: 1 to 16 distinct 0x addresses. A window is never opened unscoped. */
export declare function checkWindowTargets(targets: readonly string[]): string[];
/** Whether `window` must be replaced to serve `targets`, and why. Pure; no network. */
export declare function windowRenewal(window: AgentWindow, targets: readonly string[], thresholds?: RenewalThresholds): RenewalReason | null;
export interface EnsureWindowInput {
    rest: string;
    /** The agent's own account: the window is on it, and it signs the opening. */
    account: AgentTxSigner;
    allowedTargets: readonly string[];
    /** 1 to 17,280 blocks. */
    blocks: number;
    /** 1 to 1,000 transactions. */
    maxTxs: number;
    /** uqor the window may spend, counting each transaction's value plus its maximum fee. */
    maxValueUqor: bigint | number | string;
    thresholds?: RenewalThresholds;
    memo?: string;
    fetch?: FetchLike;
}
export interface EnsureWindowResult {
    /** Why a new window was opened, or `null` when the current one serves. */
    renewed: RenewalReason | null;
    txHash?: string;
    window: AgentWindow;
}
/**
 * Opens a scoped window on the agent's own account when it has none, it expired, it is scoped
 * differently or it is nearly used up. A new window replaces the old one and advances the
 * account's EVM nonce, so read the nonce after this returns.
 */
export declare function ensureWindow(input: EnsureWindowInput): Promise<EnsureWindowResult>;
//# sourceMappingURL=window.d.ts.map