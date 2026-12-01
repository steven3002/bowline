import {
  linkAuthenticatorMsgs,
  signAuthenticatorLinkPhantom,
  type AuthenticatorWallet,
  type FetchLike,
} from "@qorechain/sdk";
import { AgentError, toAgentError } from "./errors.js";
import type { ChainMessage, DeliveredTx } from "./result.js";

/** The longest link the chain accepts: 30 days, measured from the block time of the link. */
export const MAX_LINK_TTL_SECONDS = 2_592_000;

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

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const SELECTOR_RE = /^0x[0-9a-fA-F]{8}$/;

function amount(v: bigint | number | string, name: string): bigint {
  let n: bigint;
  try {
    n = BigInt(v);
  } catch {
    throw new AgentError(`${name} must be a whole number of uqor.`, { kind: "invalid-input" });
  }
  if (n < 0n) throw new AgentError(`${name} must not be negative.`, { kind: "invalid-input" });
  return n;
}

/** Checks a rule the way {@link linkAgent} does and returns its `allowedEvmCalls` and limits. */
export function checkAgentRule(rule: AgentRule): { allowedEvmCalls: string[]; perTx: bigint; daily: bigint; expiryUnix: bigint } {
  const permissions = rule.permissions ?? ["evm"];
  if (permissions.length !== 1 || permissions[0] !== "evm") {
    throw new AgentError('An agent link may grant only the "evm" permission.', { kind: "invalid-input" });
  }
  if (rule.enabled === false) {
    throw new AgentError("The rule must be enabled: a disabled rule sets no limit.", { kind: "invalid-input" });
  }
  const perTx = amount(rule.perTxUqor, "perTxUqor");
  const daily = amount(rule.dailyUqor, "dailyUqor");
  if (perTx === 0n || daily === 0n) {
    throw new AgentError("The rule needs both a per-transaction and a daily limit above zero.", { kind: "invalid-input" });
  }
  if (perTx > daily) {
    throw new AgentError("The per-transaction limit cannot be above the daily limit.", { kind: "invalid-input" });
  }
  if (!ADDRESS_RE.test(rule.contract)) {
    throw new AgentError(`"${rule.contract}" is not a 0x contract address.`, { kind: "invalid-input" });
  }
  if (rule.selectors.length === 0) {
    throw new AgentError("The rule must allow at least one function selector.", { kind: "invalid-input" });
  }
  const contract = rule.contract.toLowerCase();
  const allowedEvmCalls = [...new Set(rule.selectors.map((s) => {
    if (!SELECTOR_RE.test(s)) throw new AgentError(`"${s}" is not a function selector (0x + 8 hex digits).`, { kind: "invalid-input" });
    return `${contract}/${s.toLowerCase()}`;
  }))];
  const now = BigInt(rule.nowUnix ?? Math.floor(Date.now() / 1000));
  const expiryUnix = amount(rule.expiryUnix, "expiryUnix");
  if (expiryUnix <= now) throw new AgentError("The link's expiry must be in the future.", { kind: "invalid-input" });
  if (expiryUnix - now > BigInt(MAX_LINK_TTL_SECONDS)) {
    throw new AgentError("The link's expiry is more than 30 days away, which the chain refuses.", { kind: "invalid-input" });
  }
  return { allowedEvmCalls, perTx, daily, expiryUnix };
}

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
export async function assertAgentsEnabled(rest: string, fetchImpl?: FetchLike): Promise<void> {
  const f = fetchImpl ?? (globalThis.fetch as FetchLike);
  const res = await f(`${rest.replace(/\/+$/, "")}/qorechain/abstractaccount/v1/config`);
  if (!res.ok) throw new AgentError(`Could not read the agent module's config (HTTP ${res.status}).`, { kind: "chain" });
  const body = (await res.json()) as { config?: { enabled?: unknown } };
  if (body.config?.enabled !== true) {
    throw new AgentError("Agents are switched off on this network.", { kind: "disabled", code: 9, codespace: "abstractaccount" });
  }
}

/**
 * Links the agent's ed25519 key to the owner's account for `evm` with a bounding spending rule:
 * `[MsgUpdateSpendingRules, MsgRegisterAuthenticator]` in one owner-signed transaction. The rule
 * replaces every rule the account had.
 */
export async function linkAgent(input: LinkAgentInput): Promise<LinkAgentResult> {
  const checked = checkAgentRule(input);
  await assertAgentsEnabled(input.rest, input.fetch);
  const proof = await signAuthenticatorLinkPhantom({ chainId: input.chainId, account: input.owner.address, wallet: input.agentKey });
  const messages = linkAuthenticatorMsgs({
    owner: input.owner.address,
    chainId: input.chainId,
    ...proof,
    permissions: ["evm"],
    expiryUnix: checked.expiryUnix,
    label: input.label ?? "bowline-agent",
    spendingRule: {
      id: input.ruleId ?? "agent",
      enabled: true,
      perTxLimit: checked.perTx.toString(),
      dailyLimit: checked.daily.toString(),
      allowedDenoms: ["uqor"],
      allowedEvmCalls: checked.allowedEvmCalls,
    },
  });
  let tx: DeliveredTx;
  try {
    tx = await input.owner.signAndBroadcast(messages, input.memo ?? "link agent");
  } catch (err) {
    throw toAgentError(err);
  }
  if (tx.code !== 0) throw toAgentError({ code: tx.code, codespace: tx.codespace, rawLog: tx.rawLog ?? tx.raw_log });
  return { txHash: tx.transactionHash ?? tx.txhash ?? "", expiryUnix: checked.expiryUnix, allowedEvmCalls: checked.allowedEvmCalls };
}
