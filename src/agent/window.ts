import { fetchEvmWindow, openEvmWindowMsg, type FetchLike } from "@qorechain/sdk";
import { AgentError, toAgentError } from "./errors.js";
import type { AgentTxSigner } from "./link.js";
import type { DeliveredTx } from "./result.js";

/** Chain bounds of `MsgOpenEVMWindow`. */
export const MAX_WINDOW_BLOCKS = 17_280;
export const MAX_WINDOW_TXS = 1_000;
export const MAX_WINDOW_TARGETS = 16;

export type AgentWindow = Awaited<ReturnType<typeof fetchEvmWindow>>;

export type RenewalReason = "missing" | "expired" | "targets-changed" | "few-blocks" | "few-txs" | "little-value";

/** Renew when what is left of the window falls below these. */
export interface RenewalThresholds {
  minBlocks: bigint | number;
  minTxs: bigint | number;
  /** uqor; the window counts each transaction's value plus its maximum fee. */
  minValueUqor: bigint | number | string;
}

export const DEFAULT_RENEWAL_THRESHOLDS: RenewalThresholds = { minBlocks: 100, minTxs: 2, minValueUqor: 100_000 };

/** Checks a window's targets: 1 to 16 distinct 0x addresses. A window is never opened unscoped. */
export function checkWindowTargets(targets: readonly string[]): string[] {
  if (targets.length === 0) {
    throw new AgentError("A window needs at least one allowed target; an unscoped window is never opened.", { kind: "invalid-input" });
  }
  if (targets.length > MAX_WINDOW_TARGETS) {
    throw new AgentError(`A window allows at most ${MAX_WINDOW_TARGETS} targets.`, { kind: "invalid-input" });
  }
  const seen = new Set<string>();
  return targets.map((t) => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(t)) throw new AgentError(`"${t}" is not a 0x address.`, { kind: "invalid-input" });
    if (seen.has(t.toLowerCase())) throw new AgentError(`"${t}" is listed twice.`, { kind: "invalid-input" });
    seen.add(t.toLowerCase());
    return t.toLowerCase();
  });
}

/** Whether `window` must be replaced to serve `targets`, and why. Pure; no network. */
export function windowRenewal(
  window: AgentWindow,
  targets: readonly string[],
  thresholds: RenewalThresholds = DEFAULT_RENEWAL_THRESHOLDS,
): RenewalReason | null {
  const wanted = checkWindowTargets(targets);
  if (!window.found) return "missing";
  if (!window.live) return "expired";
  const have = new Set(window.allowedTargets.map((t) => t.toLowerCase()));
  if (window.nativeOnly || have.size !== wanted.length || !wanted.every((t) => have.has(t))) return "targets-changed";
  if (window.remainingBlocks < BigInt(thresholds.minBlocks)) return "few-blocks";
  if (window.remainingTxs < BigInt(thresholds.minTxs)) return "few-txs";
  if (window.remainingValue < BigInt(thresholds.minValueUqor)) return "little-value";
  return null;
}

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
export async function ensureWindow(input: EnsureWindowInput): Promise<EnsureWindowResult> {
  const targets = checkWindowTargets(input.allowedTargets);
  if (!Number.isInteger(input.blocks) || input.blocks < 1 || input.blocks > MAX_WINDOW_BLOCKS) {
    throw new AgentError(`blocks must be 1 to ${MAX_WINDOW_BLOCKS}.`, { kind: "invalid-input" });
  }
  if (!Number.isInteger(input.maxTxs) || input.maxTxs < 1 || input.maxTxs > MAX_WINDOW_TXS) {
    throw new AgentError(`maxTxs must be 1 to ${MAX_WINDOW_TXS}.`, { kind: "invalid-input" });
  }
  const maxValue = BigInt(input.maxValueUqor);
  if (maxValue <= 0n) throw new AgentError("maxValueUqor must be above zero.", { kind: "invalid-input" });

  const current = await fetchEvmWindow({ rest: input.rest, address: input.account.address, fetch: input.fetch });
  const renewed = windowRenewal(current, targets, input.thresholds);
  if (!renewed) return { renewed, window: current };

  const msg = openEvmWindowMsg({
    sender: input.account.address,
    blocks: input.blocks,
    maxTxs: input.maxTxs,
    maxValue: maxValue.toString(),
    allowedTargets: targets,
  });
  let tx: DeliveredTx;
  try {
    tx = await input.account.signAndBroadcast([msg], input.memo ?? "open agent window");
  } catch (err) {
    throw toAgentError(err);
  }
  if (tx.code !== 0) throw toAgentError({ code: tx.code, codespace: tx.codespace, rawLog: tx.rawLog ?? tx.raw_log });
  const window = await fetchEvmWindow({ rest: input.rest, address: input.account.address, fetch: input.fetch });
  return { renewed, txHash: tx.transactionHash ?? tx.txhash, window };
}
