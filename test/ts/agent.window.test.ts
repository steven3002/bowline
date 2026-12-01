import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AgentError } from "../../src/agent/errors.js";
import type { AgentTxSigner } from "../../src/agent/link.js";
import type { ChainMessage } from "../../src/agent/result.js";
import { checkWindowTargets, ensureWindow, windowRenewal, type AgentWindow } from "../../src/agent/window.js";

const AGENT = "qor1fd9g6axf64266d58a4cs9frxasaeekefrpwleu";
const A = "0x2db815e43d479107e723be424a8cd1f41b88ec70";
const B = "0x13ee04cb7346b004da42e3593e0d67983f42ea40";
const T = { minBlocks: 100, minTxs: 2, minValueUqor: 20_000 };

// The agent's window as the bench read it after opening (fetchEvmWindow), before any transaction.
const OPEN: AgentWindow = {
  found: true, live: true, openedHeight: 11001270n, expiryHeight: 11002270n, maxTxs: 3n, usedTxs: 0n, maxValue: 39750n, usedValue: 0n,
  remainingBlocks: 995n, remainingTxs: 3n, remainingValue: 39750n, nativeOnly: false, allowedTargets: [A],
};
const NONE: AgentWindow = { ...OPEN, found: false, live: false, remainingBlocks: 0n, remainingTxs: 0n, remainingValue: 0n, allowedTargets: [] };

const restWindow = (w: AgentWindow) => ({
  found: w.found, live: w.live, opened_height: String(w.openedHeight), expiry_height: String(w.expiryHeight), max_txs: String(w.maxTxs),
  used_txs: String(w.usedTxs), max_value: String(w.maxValue), used_value: String(w.usedValue), remaining_blocks: String(w.remainingBlocks),
  remaining_txs: String(w.remainingTxs), remaining_value: String(w.remainingValue), native_only: w.nativeOnly, allowed_targets: w.allowedTargets,
});

function chain(windows: AgentWindow[]) {
  const sent: ChainMessage[][] = [];
  const account: AgentTxSigner = {
    address: AGENT,
    async signAndBroadcast(messages) {
      sent.push([...messages]);
      return { code: 0, transactionHash: "51F6" };
    },
  };
  let i = 0;
  const fetch = (async (url: string) => {
    assert.match(url, new RegExp(`/qorechain/pqc/v1/evm_window/${AGENT}$`));
    return { ok: true, status: 200, json: async () => restWindow(windows[Math.min(i++, windows.length - 1)]) };
  }) as unknown as typeof globalThis.fetch;
  return { sent, account, fetch };
}

describe("agent window: renewal decisions", () => {
  it("keeps a live window with the same targets and enough left", () => {
    assert.equal(windowRenewal(OPEN, [A.toUpperCase().replace("0X", "0x")], T), null);
  });

  it("renews a missing, expired or differently scoped window", () => {
    assert.equal(windowRenewal(NONE, [A], T), "missing");
    assert.equal(windowRenewal({ ...OPEN, live: false }, [A], T), "expired");
    assert.equal(windowRenewal(OPEN, [A, B], T), "targets-changed");
    assert.equal(windowRenewal({ ...OPEN, allowedTargets: [] }, [A], T), "targets-changed");
    assert.equal(windowRenewal({ ...OPEN, nativeOnly: true }, [A], T), "targets-changed");
  });

  it("renews at each threshold, and the thresholds are the caller's", () => {
    assert.equal(windowRenewal({ ...OPEN, remainingBlocks: 99n }, [A], T), "few-blocks");
    assert.equal(windowRenewal({ ...OPEN, remainingBlocks: 100n }, [A], T), null);
    assert.equal(windowRenewal({ ...OPEN, remainingTxs: 1n }, [A], T), "few-txs");
    assert.equal(windowRenewal({ ...OPEN, remainingTxs: 2n }, [A], T), null);
    assert.equal(windowRenewal({ ...OPEN, remainingValue: 19_999n }, [A], T), "little-value");
    assert.equal(windowRenewal({ ...OPEN, remainingValue: 20_000n }, [A], T), null);
    assert.equal(windowRenewal({ ...OPEN, remainingBlocks: 99n }, [A], { ...T, minBlocks: 50 }), null);
    assert.equal(windowRenewal(OPEN, [A], { ...T, minTxs: 4 }), "few-txs");
  });

  it("never accepts an empty, oversized or duplicated target list", () => {
    const bad = (targets: string[], re: RegExp) =>
      assert.throws(() => checkWindowTargets(targets), (e: unknown) => e instanceof AgentError && re.test(e.message));
    bad([], /at least one allowed target/);
    bad(Array.from({ length: 17 }, (_, i) => `0x${i.toString(16).padStart(40, "0")}`), /at most 16/);
    bad([A, A.toUpperCase().replace("0X", "0x")], /listed twice/);
    bad(["0x1234"], /not a 0x address/);
    assert.throws(() => windowRenewal(OPEN, [], T), /at least one allowed target/);
  });
});

describe("agent window: ensureWindow", () => {
  it("opens a scoped window when there is none", async () => {
    const c = chain([NONE, OPEN]);
    const res = await ensureWindow({ rest: "https://rest.test", account: c.account, allowedTargets: [A], blocks: 1000, maxTxs: 3, maxValueUqor: 39750, thresholds: T, fetch: c.fetch });
    assert.equal(res.renewed, "missing");
    assert.equal(res.txHash, "51F6");
    assert.equal(res.window.live, true);
    assert.equal(c.sent.length, 1);
    const [msg] = c.sent[0];
    assert.equal(msg.typeUrl, "/qorechain.pqc.v1.MsgOpenEVMWindow");
    const v = msg.value as { sender: string; allowedTargets: string[]; blocks: bigint; maxTxs: bigint; maxValue: string };
    assert.equal(v.sender, AGENT);
    assert.deepEqual(v.allowedTargets, [A]);
    assert.equal(BigInt(v.blocks), 1000n);
    assert.equal(BigInt(v.maxTxs), 3n);
    assert.equal(String(v.maxValue), "39750");
  });

  it("sends nothing when the current window serves", async () => {
    const c = chain([OPEN]);
    const res = await ensureWindow({ rest: "https://rest.test", account: c.account, allowedTargets: [A], blocks: 1000, maxTxs: 3, maxValueUqor: 39750, thresholds: T, fetch: c.fetch });
    assert.equal(res.renewed, null);
    assert.equal(c.sent.length, 0);
  });

  it("refuses bounds the chain refuses before reading anything", async () => {
    const c = chain([NONE]);
    const base = { rest: "https://rest.test", account: c.account, allowedTargets: [A], blocks: 1000, maxTxs: 3, maxValueUqor: 1, fetch: c.fetch };
    await assert.rejects(ensureWindow({ ...base, blocks: 17_281 }), /blocks must be 1 to 17280/);
    await assert.rejects(ensureWindow({ ...base, maxTxs: 1001 }), /maxTxs must be 1 to 1000/);
    await assert.rejects(ensureWindow({ ...base, maxValueUqor: 0 }), /above zero/);
    await assert.rejects(ensureWindow({ ...base, allowedTargets: [] }), /at least one allowed target/);
    assert.equal(c.sent.length, 0);
  });
});
