import type { MessageSignature } from "@qorechain/qoresign";
import { verifyMessageWithChain } from "@qorechain/qoresign/network";
import { nativeAddress } from "../address/convert.js";
import { DEFAULT_APPROVAL_EVM_CHAIN_ID, assertValidApprovalText } from "../approval/text.js";
import { AgentError } from "./errors.js";

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The shape of `verifyMessageWithChain` from `@qorechain/qoresign/network`; tests pass a double. */
export type ChainVerifier = (opts: {
  rest: string;
  chainId: string;
  signer: string;
  data: string;
  signature: MessageSignature;
  requirePq?: boolean;
  fetch?: Fetch;
}) => Promise<{ possessionProven: boolean }>;

export interface CheckInstructionInput {
  rest: string;
  /** The Cosmos chain id the text was signed for, e.g. `qorechain-diana`. */
  chainId: string;
  /** The signer's `qor1…` or `0x` address. */
  signer: string;
  /** The signed text, built as `approvalText` builds it: `app|action|9800|…fields`. */
  text: string;
  signature: MessageSignature;
  /** The first field, e.g. `myapp-v1`. */
  app: string;
  /** The second field. */
  action: string;
  /** Position of the Unix-seconds expiry among the fields; defaults to the last one. */
  expiryIndex?: number;
  /** Current Unix seconds; defaults to the clock. */
  nowUnix?: number;
  fetch?: Fetch;
  verify?: ChainVerifier;
}

export interface CheckedInstruction {
  /** The signer's `qor1…` address. */
  signer: string;
  app: string;
  action: string;
  /** Every field after the EVM chain id, the expiry included. */
  fields: string[];
  expiryUnix: bigint;
}

/**
 * Checks a signed instruction: both signature layers against the signer's registered ML-DSA-87 key
 * (whose possession must be proven), then the app, the action, chain id 9800 and an expiry in the
 * future. Checking that its nonce is unused is the caller's job.
 */
export async function checkInstruction(input: CheckInstructionInput): Promise<CheckedInstruction> {
  assertValidApprovalText(input.text);
  let signer: string;
  try {
    signer = nativeAddress(input.signer);
  } catch (err) {
    throw new AgentError(`"${input.signer}" is not an account address.`, { kind: "invalid-input", cause: err });
  }

  const verify = input.verify ?? (verifyMessageWithChain as ChainVerifier);
  let proven: boolean;
  try {
    ({ possessionProven: proven } = await verify({
      rest: input.rest,
      chainId: input.chainId,
      signer,
      data: input.text,
      signature: input.signature,
      requirePq: true,
      fetch: input.fetch,
    }));
  } catch (err) {
    throw new AgentError("The instruction's signature does not check out against the signer's key on chain.", {
      kind: "not-allowed",
      cause: err,
    });
  }
  if (!proven) {
    throw new AgentError("The signer's post-quantum key has no proof of possession on chain.", { kind: "not-allowed" });
  }

  const parts = input.text.split("|");
  if (parts.length < 4) throw new AgentError("The instruction has too few fields.", { kind: "invalid-input" });
  const [app, action, evmChainId, ...fields] = parts;
  if (app !== input.app) throw new AgentError(`The instruction is for "${app}", not "${input.app}".`, { kind: "not-allowed" });
  if (action !== input.action) {
    throw new AgentError(`The instruction is "${action}", not "${input.action}".`, { kind: "not-allowed" });
  }
  if (evmChainId !== DEFAULT_APPROVAL_EVM_CHAIN_ID) {
    throw new AgentError(`The instruction is for chain ${evmChainId}, not ${DEFAULT_APPROVAL_EVM_CHAIN_ID}.`, { kind: "not-allowed" });
  }
  const expiryField = fields[input.expiryIndex ?? fields.length - 1];
  if (expiryField === undefined || !/^\d+$/.test(expiryField)) {
    throw new AgentError("The instruction has no Unix-seconds expiry where one is expected.", { kind: "invalid-input" });
  }
  const expiryUnix = BigInt(expiryField);
  if (expiryUnix <= BigInt(input.nowUnix ?? Math.floor(Date.now() / 1000))) {
    throw new AgentError("The instruction has expired.", { kind: "expired" });
  }
  return { signer, app, action, fields, expiryUnix };
}
