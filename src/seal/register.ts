import {
  QoreSealError,
  describeKemRegistryError,
  sealKeysFromSeed,
  sealSeedFromMnemonic,
  signRecipientCard,
  verifyRecipientCard,
  type RecipientCard,
} from "@qorechain/qoreseal";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { parseAddress } from "@qorechain/qoresign";
import { fetchPqKeyStatus, type FetchLike } from "@qorechain/qoresign/network";
import {
  EthNativeSigner,
  KEM_ALGORITHM_ML_KEM_1024,
  buildRegisterPqcKeyMsg,
  deriveUnifiedAccount,
  msg,
  signProofOfPossession,
  type EthBroadcaster,
  type FetchLike as SdkFetch,
  type UnifiedAccount,
} from "@qorechain/sdk";
import { hexToBytes, type Hex } from "viem";
import { sealKeyFileFromSeed, type SealKeyFile } from "./keyFile.js";

/**
 * Gas limits for the two registrations: about 2x the gas each used on qorechain-diana in the seal
 * bench (ML-DSA-87 key 297,140 and 298,433; ML-KEM-1024 key 267,675 and 269,057).
 */
export const DEFAULT_REGISTER_GAS = { pqcKey: 600_000, kemKey: 550_000 } as const;
/** The SDK's default gas price, in uqor per unit of gas. */
export const DEFAULT_GAS_PRICE_UQOR = 0.15;

export interface RegisterSealKeyInput {
  /** The account's BIP-39 mnemonic. It is used in memory only and never returned or stored. */
  mnemonic: string;
  /** HD index of the account (`m/44'/60'/0'/0/<index>`, as QoreX derives it). Default 0. */
  accountIndex?: number;
  /** Seal key index given to `sealSeedFromMnemonic`. Defaults to `accountIndex`; pick a new one to rotate. */
  sealIndex?: number;
  /** The address QoreX shows for this mnemonic (`qor1` or `0x`); registration stops if it differs. */
  expectedAddress?: string;
  chainId: string;
  rest: string;
  /** Broadcasts a signed transaction and waits for it, for example `await StargateClient.connect(rpc)`. */
  transport: EthBroadcaster;
  /** Card date; defaults to now. */
  issuedAt?: Date | string;
  gas?: { pqcKey?: number; kemKey?: number };
  gasPriceUqor?: number;
  fetch?: FetchLike;
}

export interface RegisterSealKeyResult {
  /** The account's `qor1…` and `0x` forms. */
  address: string;
  evmAddress: string;
  card: RecipientCard;
  keyFile: SealKeyFile;
  /** The ML-KEM registration; `undefined` when the same key was already registered. */
  kemTxHash?: string;
  /** The ML-DSA-87 registration; `undefined` when the key was already registered. */
  pqcTxHash?: string;
}

/** A registration transaction the chain refused, with its plain-English reason. */
export class SealRegistrationError extends Error {
  readonly step: "pqc-key" | "kem-key";
  readonly code?: number;
  readonly codespace?: string;
  readonly txHash?: string;

  constructor(step: "pqc-key" | "kem-key", message: string, details: { code?: number; codespace?: string; txHash?: string } = {}) {
    super(message);
    this.name = "SealRegistrationError";
    this.step = step;
    this.code = details.code;
    this.codespace = details.codespace;
    this.txHash = details.txHash;
  }
}

interface Delivered {
  transactionHash: string;
  code: number;
  rawLog?: string;
  codespace?: string;
}

async function accountSequence(rest: string, address: string, f: FetchLike): Promise<{ accountNumber: bigint; sequence: bigint }> {
  const res = await f(`${rest.replace(/\/+$/, "")}/cosmos/auth/v1beta1/accounts/${address}`);
  if (!res.ok) throw new QoreSealError("NETWORK_UNAVAILABLE", `${address} does not exist on chain yet: fund it first (HTTP ${res.status}).`);
  const body = (await res.json()) as { account?: { base_account?: Record<string, string> } & Record<string, unknown> };
  const base = (body.account?.base_account ?? body.account ?? {}) as Record<string, unknown>;
  return { accountNumber: BigInt(String(base.account_number ?? "0")), sequence: BigInt(String(base.sequence ?? "0")) };
}

async function broadcast(
  input: RegisterSealKeyInput,
  account: UnifiedAccount,
  step: "pqc-key" | "kem-key",
  signMode: "classical" | "hybrid",
  message: ReturnType<typeof buildRegisterPqcKeyMsg>,
  gas: number,
): Promise<string> {
  const f = input.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const { accountNumber, sequence } = await accountSequence(input.rest, account.cosmos, f);
  const signer = new EthNativeSigner(account, { signMode, rest: input.rest, fetch: input.fetch as SdkFetch | undefined });
  const fee = { amount: [{ denom: "uqor", amount: String(Math.ceil(gas * (input.gasPriceUqor ?? DEFAULT_GAS_PRICE_UQOR))) }], gas: String(gas) };
  let res: Delivered;
  try {
    res = await signer.signAndBroadcast(input.transport, { chainId: input.chainId, accountNumber, sequence, messages: [message], fee, memo: "" });
  } catch (err) {
    const e = err as { code?: number; codespace?: string; transactionHash?: string; message?: string };
    throw new SealRegistrationError(step, e.message ?? String(err), { code: e.code, codespace: e.codespace, txHash: e.transactionHash });
  }
  if (res.code !== 0) {
    const reason = (res.codespace && describeKemRegistryError(res.codespace, res.code)) ?? res.rawLog ?? `code ${res.code}`;
    throw new SealRegistrationError(step, `The chain refused the ${step === "pqc-key" ? "ML-DSA-87" : "ML-KEM-1024"} registration: ${reason}`, {
      code: res.code,
      codespace: res.codespace,
      txHash: res.transactionHash,
    });
  }
  return res.transactionHash;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Reads until `done` holds, a few times over about 10 s: a REST node can be a block behind the broadcast. */
async function readUntil<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  let value = await read();
  for (let attempt = 0; attempt < 5 && !done(value); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    value = await read();
  }
  return value;
}

/**
 * Registers the account's ML-KEM-1024 key and signs its recipient card (Node only):
 * 1. derives the account from the mnemonic as QoreX does and checks `expectedAddress`;
 * 2. registers the ML-DSA-87 key with its proof of possession, if the account has none;
 * 3. registers the ML-KEM-1024 key in a hybrid-signed transaction, unless it is already the registered one;
 * 4. signs the card with both signing keys and checks it against the keys now on chain.
 */
export async function registerSealKey(input: RegisterSealKeyInput): Promise<RegisterSealKeyResult> {
  const accountIndex = input.accountIndex ?? 0;
  const sealIndex = input.sealIndex ?? accountIndex;
  const account = await deriveUnifiedAccount(input.mnemonic, accountIndex);
  if (input.expectedAddress !== undefined && parseAddress(input.expectedAddress).bech32 !== account.cosmos) {
    throw new QoreSealError("INVALID_ARGUMENT", `The mnemonic gives ${account.cosmos} at index ${accountIndex}, not ${input.expectedAddress}.`);
  }
  const seed = sealSeedFromMnemonic({ mnemonic: input.mnemonic, index: sealIndex });
  const keys = sealKeysFromSeed(seed);
  const net = { rest: input.rest, fetch: input.fetch, address: account.cosmos };

  let pqcTxHash: string | undefined;
  if (!(await fetchPqKeyStatus(net)).registered) {
    const proofOfPossession = signProofOfPossession({ chainId: input.chainId, account: account.cosmos, keypair: account.pqc });
    const message = buildRegisterPqcKeyMsg(account.cosmos, { pqcKeypair: account.pqc, proofOfPossession });
    pqcTxHash = await broadcast(input, account, "pqc-key", "classical", message, input.gas?.pqcKey ?? DEFAULT_REGISTER_GAS.pqcKey);
  }
  const pq = await readUntil(() => fetchPqKeyStatus(net), (s) => s.registered && s.publicKey !== undefined);
  if (!pq.publicKey || !sameBytes(pq.publicKey, account.pqc.publicKey)) {
    throw new SealRegistrationError("pqc-key", `${account.cosmos} has a different ML-DSA-87 key on chain than this mnemonic gives.`);
  }

  let kemTxHash: string | undefined;
  const isOurs = (k: { registered: boolean; publicKey?: Uint8Array }) => k.registered && !!k.publicKey && sameBytes(k.publicKey, keys.mlkemPublicKey);
  if (!isOurs(await fetchKemKey(net))) {
    const message = msg.pqc.registerKemKey({ sender: account.cosmos, algorithmId: KEM_ALGORITHM_ML_KEM_1024, publicKey: keys.mlkemPublicKey });
    kemTxHash = await broadcast(input, account, "kem-key", "hybrid", message, input.gas?.kemKey ?? DEFAULT_REGISTER_GAS.kemKey);
  }
  const kem = await readUntil(() => fetchKemKey(net), isOurs);
  if (!isOurs(kem)) {
    throw new SealRegistrationError("kem-key", `The chain does not show the new ML-KEM-1024 key for ${account.cosmos}.`, { txHash: kemTxHash });
  }

  const card = signRecipientCard({
    chainId: input.chainId,
    address: account.cosmos,
    keys,
    classicalKey: { type: "eth_secp256k1", privateKey: hexToBytes(account.privateKey as Hex), publicKey: hexToBytes(account.publicKey as Hex) },
    pqKey: { secretKey: account.pqc.secretKey },
    issuedAt: input.issuedAt,
  });
  verifyRecipientCard({ card, chainId: input.chainId, address: account.cosmos, pqPublicKey: pq.publicKey, mlkemPublicKey: keys.mlkemPublicKey });
  const keyFile = sealKeyFileFromSeed({ address: account.cosmos, chainId: input.chainId, index: sealIndex, seed });
  return { address: account.cosmos, evmAddress: account.evm, card, keyFile, kemTxHash, pqcTxHash };
}
