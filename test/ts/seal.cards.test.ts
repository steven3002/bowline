import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { QoreSealError, type RecipientCard } from "@qorechain/qoreseal";
import { hexToBytes, keccak256, toFunctionSelector, type Address, type Hex } from "viem";
import { cardBytes, cardFromBytes, cardHash, findCard, publishCardData, type CardReader } from "../../src/seal/cards.js";

interface BenchEvent {
  account: Address;
  blockNumber: string;
  logIndex: number;
  transactionHash: Hex;
  card: Hex;
}
const bench = JSON.parse(readFileSync(new URL("../vectors/seal-bench.json", import.meta.url), "utf8")) as {
  contract: Address;
  deployBlock: string;
  head: string;
  accounts: { index: number; cosmos: string; evm: Address }[];
  storedHash: Record<string, Hex>;
  events: BenchEvent[];
};
const ZERO = `0x${"0".repeat(64)}` as Hex;
const [a0, a1, a2] = bench.accounts;
const FROM = BigInt(bench.deployBlock);

/** Answers like the testnet RPC did for the bench, from the saved events and stored hashes. */
function reader(opts: { events?: BenchEvent[]; stored?: Record<string, Hex>; maxRange?: bigint } = {}) {
  const events = opts.events ?? bench.events;
  const stored = opts.stored ?? bench.storedHash;
  const calls: { from: bigint; to: bigint }[] = [];
  const r: CardReader = {
    async getBlockNumber() {
      return BigInt(bench.head);
    },
    async readContract({ args }) {
      const key = Object.keys(stored).find((k) => k.toLowerCase() === args[0].toLowerCase());
      return key ? stored[key] : ZERO;
    },
    async getLogs({ args, fromBlock, toBlock }) {
      calls.push({ from: fromBlock, to: toBlock });
      if (toBlock - fromBlock + 1n > (opts.maxRange ?? 10_000n)) throw new Error("maximum [from, to] blocks distance: 10000");
      return events
        .filter((e) => e.account.toLowerCase() === args.account.toLowerCase() && BigInt(e.blockNumber) >= fromBlock && BigInt(e.blockNumber) <= toBlock)
        .map((e) => ({ args: { account: e.account, card: e.card }, blockNumber: BigInt(e.blockNumber), logIndex: e.logIndex }));
    },
  };
  return { r, calls };
}
const refused = (p: Promise<unknown>, reason: string) =>
  assert.rejects(p, (e: unknown) => e instanceof QoreSealError && e.code === "CARD_INVALID" && (e.details as { reason?: string }).reason === reason);

describe("seal cards: the bench's published cards", () => {
  it("the published bytes are cardBytes(card), and their keccak256 is the stored hash of the newest one", () => {
    for (const e of bench.events) {
      const bytes = hexToBytes(e.card);
      const card = cardFromBytes(bytes);
      assert.deepEqual(cardBytes(card), bytes);
      assert.equal(cardHash(card), keccak256(bytes));
    }
    for (const a of [a0, a1]) {
      const newest = bench.events.filter((e) => e.account.toLowerCase() === a.evm.toLowerCase()).at(-1)!;
      assert.equal(cardHash(hexToBytes(newest.card)), bench.storedHash[a.evm]);
    }
  });

  it("finds each account's newest card by 0x or qor1 address", async () => {
    for (const [a, account] of [[a0, a0.evm], [a1, a1.cosmos]] as const) {
      const { r } = reader();
      const found = await findCard({ publicClient: r, contract: bench.contract, account, fromBlock: FROM });
      assert.equal(found.hash, bench.storedHash[a.evm]);
      assert.equal(found.card.address, a.cosmos);
    }
  });

  it("returns the newer of two cards published by the same account", async () => {
    const mine = bench.events.filter((e) => e.account.toLowerCase() === a0.evm.toLowerCase());
    assert.ok(mine.length >= 2, "the bench published index 0's card twice");
    const { r } = reader();
    const found = await findCard({ publicClient: r, contract: bench.contract, account: a0.evm, fromBlock: FROM });
    assert.equal(found.hash, keccak256(hexToBytes(mine.at(-1)!.card)));
    assert.notEqual(found.hash, keccak256(hexToBytes(mine[0].card)));
    assert.equal(found.blockNumber, BigInt(mine.at(-1)!.blockNumber));
  });

  it("searches back in steps no wider than the RPC allows, and stops at fromBlock", async () => {
    const { r, calls } = reader({ maxRange: 50n });
    const found = await findCard({ publicClient: r, contract: bench.contract, account: a1.evm, fromBlock: FROM, blockRange: 50n });
    assert.equal(found.card.address, a1.cosmos);
    assert.ok(calls.every((c) => c.to - c.from + 1n <= 50n && c.from >= FROM));
    assert.equal(calls[0].to, BigInt(bench.head));
    const late = reader();
    await refused(findCard({ publicClient: late.r, contract: bench.contract, account: a1.evm, fromBlock: BigInt(bench.head) }), "not-found");
  });
});

describe("seal cards: refusals", () => {
  it("refuses an account that never published a card", async () => {
    const { r, calls } = reader();
    await refused(findCard({ publicClient: r, contract: bench.contract, account: a2.cosmos, fromBlock: FROM }), "not-published");
    assert.equal(calls.length, 0);
  });

  it("refuses a newest card that does not match the stored hash", async () => {
    const stored = { ...bench.storedHash, [a1.evm]: keccak256("0x01") };
    const { r } = reader({ stored });
    await refused(findCard({ publicClient: r, contract: bench.contract, account: a1.evm, fromBlock: FROM }), "hash-mismatch");
  });

  it("refuses a card that names another account, even when its hash is stored", async () => {
    const theirs = bench.events.find((e) => e.account.toLowerCase() === a1.evm.toLowerCase())!;
    const events = [{ ...theirs, account: a0.evm }];
    const { r } = reader({ events, stored: { [a0.evm]: keccak256(theirs.card) } });
    await refused(findCard({ publicClient: r, contract: bench.contract, account: a0.evm, fromBlock: FROM }), "other-account");
  });

  it("refuses published bytes that are not a card", () => {
    assert.throws(() => cardFromBytes(new TextEncoder().encode("hello")), (e: unknown) => e instanceof QoreSealError && e.code === "CARD_INVALID");
    assert.throws(() => cardFromBytes(new TextEncoder().encode('{"version":2}')), (e: unknown) => e instanceof QoreSealError && e.code === "CARD_INVALID");
  });

  it("encodes publishCard(bytes) with the selector solc gave the bench contract", () => {
    const card = cardFromBytes(hexToBytes(bench.events[0].card)) as RecipientCard;
    const data = publishCardData(card);
    assert.equal(data.slice(0, 10), "0x469e2fa8");
    assert.equal(toFunctionSelector("publishCard(bytes)"), "0x469e2fa8");
  });
});
