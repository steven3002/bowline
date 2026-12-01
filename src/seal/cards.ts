import { QoreSealError, type RecipientCard } from "@qorechain/qoreseal";
import { parseAddress } from "@qorechain/qoresign";
import { bytesToHex, bytesToString, encodeFunctionData, hexToBytes, keccak256, stringToBytes, type Address, type Hex } from "viem";

/** The card functions and event every encrypted app's contract has. */
export const SEAL_CARDS_ABI = [
  {
    type: "function",
    name: "publishCard",
    stateMutability: "nonpayable",
    inputs: [{ name: "card", type: "bytes" }],
    outputs: [],
  },
  {
    type: "function",
    name: "cardHash",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "event",
    name: "CardPublished",
    anonymous: false,
    inputs: [
      { name: "account", type: "address", indexed: true },
      { name: "card", type: "bytes", indexed: false },
    ],
  },
] as const;

/** The widest `eth_getLogs` range the public testnet EVM RPCs accept. */
export const DEFAULT_LOG_BLOCK_RANGE = 10_000n;

const CARD_PUBLISHED = SEAL_CARDS_ABI[2];
const ZERO_HASH = `0x${"0".repeat(64)}`;

/** Minimal viem public client surface {@link findCard} needs. */
export interface CardReader {
  getBlockNumber(): Promise<bigint>;
  readContract(args: { address: Address; abi: typeof SEAL_CARDS_ABI; functionName: "cardHash"; args: readonly [Address] }): Promise<Hex>;
  getLogs(args: {
    address: Address;
    event: typeof CARD_PUBLISHED;
    args: { account: Address };
    fromBlock: bigint;
    toBlock: bigint;
  }): Promise<readonly { args: { account?: Address; card?: Hex }; blockNumber: bigint | null; logIndex: number | null }[]>;
}

const cardError = (reason: string, message: string) => new QoreSealError("CARD_INVALID", message, { reason });

/** The bytes published on chain for a card: its JSON, UTF-8 encoded. */
export function cardBytes(card: RecipientCard): Uint8Array {
  return stringToBytes(JSON.stringify(card));
}

/** `keccak256` of {@link cardBytes}, the value the contract stores in `cardHash`. */
export function cardHash(card: RecipientCard | Uint8Array): Hex {
  return keccak256(card instanceof Uint8Array ? card : cardBytes(card));
}

/** Call data for `publishCard(cardBytes(card))`, for any wallet or client that sends it. */
export function publishCardData(card: RecipientCard): Hex {
  return encodeFunctionData({ abi: SEAL_CARDS_ABI, functionName: "publishCard", args: [bytesToHex(cardBytes(card))] });
}

/** Reads a card back from published bytes. Its signature is checked later, against the chain, when sealing. */
export function cardFromBytes(bytes: Uint8Array): RecipientCard {
  let card: unknown;
  try {
    card = JSON.parse(bytesToString(bytes));
  } catch {
    throw cardError("not-a-card", "The published card is not JSON.");
  }
  const c = card as Partial<RecipientCard> | null;
  if (!c || typeof c !== "object" || c.version !== 1 || typeof c.address !== "string" || typeof c.chainId !== "string" || !c.signature) {
    throw cardError("not-a-card", "The published bytes are not a recipient card.");
  }
  return c as RecipientCard;
}

export interface FindCardInput {
  publicClient: CardReader;
  /** The app contract that emits `CardPublished`. */
  contract: Address;
  /** The account, in `0x` or `qor1` form. */
  account: string;
  /** The block the contract was deployed in: the search goes no further back. */
  fromBlock: bigint;
  /** The newest block searched; defaults to the latest. */
  toBlock?: bigint;
  /** Blocks per `eth_getLogs` request; defaults to {@link DEFAULT_LOG_BLOCK_RANGE}. */
  blockRange?: bigint;
}

export interface FoundCard {
  card: RecipientCard;
  hash: Hex;
  blockNumber: bigint;
}

/**
 * Finds the account's newest `CardPublished` card, searching back from `toBlock`, and checks it
 * against the hash the contract stores. Refuses with `CARD_INVALID` when there is no card, when the
 * newest card does not match the stored hash, or when it names another account.
 */
export async function findCard(input: FindCardInput): Promise<FoundCard> {
  const account = parseAddress(input.account);
  const evm = account.hex as Address;
  const stored = (await input.publicClient.readContract({
    address: input.contract,
    abi: SEAL_CARDS_ABI,
    functionName: "cardHash",
    args: [evm],
  })).toLowerCase() as Hex;
  if (stored === ZERO_HASH) throw cardError("not-published", `${account.bech32} has not published a card.`);
  const range = input.blockRange ?? DEFAULT_LOG_BLOCK_RANGE;
  if (range <= 0n) throw new QoreSealError("INVALID_ARGUMENT", "blockRange must be above zero.");
  let to = input.toBlock ?? (await input.publicClient.getBlockNumber());
  while (to >= input.fromBlock) {
    const from = to - range + 1n > input.fromBlock ? to - range + 1n : input.fromBlock;
    const logs = await input.publicClient.getLogs({ address: input.contract, event: CARD_PUBLISHED, args: { account: evm }, fromBlock: from, toBlock: to });
    const newest = [...logs]
      .filter((l) => l.args.card !== undefined && l.args.account?.toLowerCase() === evm.toLowerCase())
      .sort((a, b) => (a.blockNumber === b.blockNumber ? (a.logIndex ?? 0) - (b.logIndex ?? 0) : (a.blockNumber ?? 0n) < (b.blockNumber ?? 0n) ? -1 : 1))
      .at(-1);
    if (newest) {
      const bytes = hexToBytes(newest.args.card as Hex);
      const hash = cardHash(bytes);
      if (hash !== stored) throw cardError("hash-mismatch", `The newest card of ${account.bech32} does not match the hash the contract stores.`);
      const card = cardFromBytes(bytes);
      if (card.address !== account.bech32) throw cardError("other-account", `The card published by ${account.bech32} is for ${card.address}.`);
      return { card, hash, blockNumber: newest.blockNumber ?? to };
    }
    to = from - 1n;
  }
  throw cardError("not-found", `No CardPublished event for ${account.bech32} was found from block ${input.fromBlock}.`);
}
