import { buildPhantomExecuteEvm, fetchAuthNonce, type AuthenticatorWallet, type FetchLike } from "@qorechain/sdk";
import { AgentError, toAgentError } from "./errors.js";
import type { AgentTxSigner } from "./link.js";
import { parseExecution, readExecution, type ExecutionOutcome } from "./result.js";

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

function callData(data: `0x${string}` | Uint8Array): Uint8Array {
  if (data instanceof Uint8Array) return data;
  const hex = data.slice(2);
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new AgentError("The call data is not hex.", { kind: "invalid-input" });
  }
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
}

/**
 * Calls a contract from the owner's account as the linked agent: the agent key signs the v2 request
 * (which binds the gas limit) with the key's own nonce, and the relayer signs, pays and broadcasts it.
 *
 * A refusal by the agent's rule comes back as `success: false` with a reason, not as an exception.
 * A transaction the chain rejects outright throws an `AgentError`; a stale nonce is re-read and
 * retried once.
 */
export async function executeAsAgent(input: ExecuteAsAgentInput): Promise<ExecuteAsAgentResult> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(input.to)) {
    throw new AgentError(`"${input.to}" is not a 0x contract address.`, { kind: "invalid-input" });
  }
  if (BigInt(input.gasLimit) <= 0n) throw new AgentError("The gas limit must be above zero.", { kind: "invalid-input" });
  const value = BigInt(input.valueWei ?? 0n);
  if (value < 0n) throw new AgentError("The value must not be negative.", { kind: "invalid-input" });
  const data = callData(input.data);
  const pubkey = input.agentKey.publicKey instanceof Uint8Array ? input.agentKey.publicKey : input.agentKey.publicKey.toBytes();

  const attempt = async (): Promise<ExecuteAsAgentResult> => {
    const { nonce } = await fetchAuthNonce({ rest: input.rest, address: input.owner, pubkey, fetch: input.fetch });
    const msg = await buildPhantomExecuteEvm({
      wallet: input.agentKey,
      relayer: input.relayer.address,
      chainId: input.chainId,
      account: input.owner,
      to: input.to,
      value: value.toString(),
      data,
      gasLimit: input.gasLimit,
      nonce,
      digestVersion: "v2",
    });
    const tx = await input.relayer.signAndBroadcast([msg], input.memo ?? "agent call");
    if (tx.code !== 0) throw toAgentError({ code: tx.code, codespace: tx.codespace, rawLog: tx.rawLog ?? tx.raw_log });
    const txHash = tx.transactionHash ?? tx.txhash ?? "";
    const outcome = tx.msgResponses || tx.data
      ? parseExecution({ ...tx, transactionHash: txHash }, [msg])
      : await readExecution({ rest: input.rest, txHash, messages: [msg], fetch: input.fetch });
    return { ...outcome, nonce };
  };

  try {
    return await attempt();
  } catch (err) {
    const e = toAgentError(err);
    if (e.kind !== "stale-nonce") throw e;
  }
  try {
    return await attempt();
  } catch (err) {
    throw toAgentError(err);
  }
}
