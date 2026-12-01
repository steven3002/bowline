import assert from "node:assert/strict";
import { generateKeyPairSync, sign, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { evmAuthSignBytesV2 } from "@qorechain/sdk";
import { AgentError, agentErrorFrom, toAgentError } from "../../src/agent/errors.js";
import { executeAsAgent } from "../../src/agent/execute.js";
import type { AgentTxSigner } from "../../src/agent/link.js";
import type { ChainMessage } from "../../src/agent/result.js";
import { msgResponsesFromData, parseExecution, readExecution, type DeliveredTx } from "../../src/agent/result.js";

interface Vector {
  id: string;
  expectSuccess: boolean | null;
  txResponse: DeliveredTx & { txhash: string };
  expectedChainReason: string;
}
const vectors = JSON.parse(readFileSync(new URL("../vectors/agent-executions.json", import.meta.url), "utf8")) as {
  executions: Vector[];
  notExecutions: Vector[];
};
const byId = (id: string) => vectors.executions.find((v) => v.id === id)!;

describe("agent result: saved bench transactions", () => {
  it("has the seven bench executions, all with code 0", () => {
    assert.equal(vectors.executions.length, 7);
    for (const v of vectors.executions) assert.equal(v.txResponse.code, 0);
  });

  for (const v of vectors.executions) {
    it(`${v.id}: success=${v.expectSuccess}`, () => {
      const out = parseExecution(v.txResponse);
      assert.equal(out.txHash, v.txResponse.txhash);
      assert.equal(out.success, v.expectSuccess);
      assert.equal(out.executions.length, 1);
      assert.equal(out.chainReason, v.expectedChainReason);
      if (v.expectSuccess) {
        assert.equal(out.reason, "");
        assert.equal(out.error, undefined);
      } else {
        assert.ok(out.error instanceof AgentError);
        assert.notEqual(out.reason, "");
      }
    });
  }

  it("reads a refusal in a code-0 transaction as a refusal, never a success", () => {
    for (const id of ["over-per-tx-cap", "over-daily-cap", "other-selector", "other-contract"]) {
      const v = byId(id);
      assert.equal(v.txResponse.code, 0);
      assert.ok(v.txResponse.events?.some((e) => e.type === "abstractaccount_execution_failed"));
      assert.equal(parseExecution(v.txResponse).success, false);
    }
  });

  it("says what is left today for a daily-limit refusal", () => {
    const out = parseExecution(byId("over-daily-cap").txResponse);
    assert.equal(out.error?.kind, "limit");
    assert.equal(out.error?.code, 5);
    assert.equal(out.error?.leftTodayUqor, 500_000n);
    assert.match(out.reason, /0\.5 QOR left today/);
  });

  it("maps a per-transaction refusal to code 5 and a call outside the rule to code 10", () => {
    assert.equal(parseExecution(byId("over-per-tx-cap").txResponse).error?.code, 5);
    for (const id of ["other-selector", "other-contract"]) {
      const e = parseExecution(byId(id).txResponse).error;
      assert.equal(e?.kind, "not-allowed");
      assert.equal(e?.code, 10);
    }
  });

  it("decodes the msg_responses of the REST data field", () => {
    const [r] = msgResponsesFromData(byId("within-cap").txResponse.data!);
    assert.equal(r.typeUrl, "/qorechain.abstractaccount.v1.MsgExecuteEVMResponse");
    assert.ok(r.value.length > 0);
  });

  it("refuses to read a transaction that holds no agent execution", () => {
    assert.throws(() => parseExecution(vectors.notExecutions[0].txResponse), /holds no agent execution/);
  });

  it("refuses malformed data", () => {
    assert.throws(() => msgResponsesFromData("zz"), /not hex/);
    assert.throws(() => msgResponsesFromData("12ff"), /Malformed/);
  });

  it("reports a transaction with a non-zero code as failed", () => {
    const out = parseExecution({ txhash: "AA", code: 11, codespace: "abstractaccount", raw_log: "authenticator signature replay binding mismatch" });
    assert.equal(out.success, false);
    assert.equal(out.error?.kind, "stale-nonce");
  });

  it("readExecution fetches the transaction over REST", async () => {
    const v = byId("over-daily-cap");
    let calls = 0;
    const out = await readExecution({
      rest: "https://rest.test/",
      txHash: v.txResponse.txhash,
      intervalMs: 0,
      fetch: (async (url: string) => {
        calls++;
        assert.equal(url, `https://rest.test/cosmos/tx/v1beta1/txs/${v.txResponse.txhash}`);
        return calls === 1 ? { ok: false, status: 404, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ tx_response: v.txResponse }) };
      }) as unknown as typeof fetch,
    });
    assert.equal(calls, 2);
    assert.equal(out.success, false);
  });
});

describe("agent errors", () => {
  it("maps codes 5, 6, 9, 10 and 11 (abstractaccount) and 21 (pqc) to plain messages", () => {
    const cases: Array<[string, number, string, RegExp]> = [
      ["abstractaccount", 5, "limit", /spending limit/],
      ["abstractaccount", 6, "expired", /link has expired/],
      ["abstractaccount", 9, "disabled", /switched off/],
      ["abstractaccount", 10, "not-allowed", /not allowed/],
      ["abstractaccount", 11, "stale-nonce", /stale nonce/],
      ["pqc", 21, "relayer-signature", /relayer's own signature/],
    ];
    for (const [codespace, code, kind, message] of cases) {
      const e = agentErrorFrom({ codespace, code });
      assert.equal(e.kind, kind);
      assert.equal(e.code, code);
      assert.match(e.message, message);
    }
  });

  it("recognises the chain's text when the codespace is missing", () => {
    const e = toAgentError(Object.assign(new Error('transaction failed in module "undefined" with code 1'), { code: 1, codespace: "undefined", rawLog: "x: hybrid PQC signature verification failed" }));
    assert.equal(e.kind, "relayer-signature");
  });

  it("keeps an unknown refusal's own text", () => {
    const e = agentErrorFrom({ code: 7, codespace: "bank", reason: "insufficient funds" });
    assert.equal(e.kind, "chain");
    assert.match(e.message, /insufficient funds/);
  });
});

describe("agent execute: executeAsAgent", () => {
  const OWNER = "qor1e3my0se88aruduhv0d5hyscvsahg9048vy4yku";
  const RELAYER = "qor1fd9g6axf64266d58a4cs9frxasaeekefrpwleu";
  const A = "0x2db815e43d479107e723be424a8cd1f41b88ec70";
  const DATA = "0x0c11dedd000000000000000000000000cc7647c3273f47c6f2ec7b6972430c876e82bea7" as const;
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pub = new Uint8Array(Buffer.from(publicKey.export({ format: "jwk" }).x as string, "base64url"));
  const agentKey = { publicKey: pub, async signMessage(m: Uint8Array) { return { signature: new Uint8Array(sign(null, m, privateKey)) }; } };
  const nonceFetch = (nonces: string[]) => {
    let i = 0;
    return (async (url: string) => {
      assert.equal(url, `https://rest.test/qorechain/abstractaccount/v1/auth_nonce/${OWNER}/${Buffer.from(pub).toString("hex")}`);
      return { ok: true, status: 200, json: async () => ({ nonce: nonces[Math.min(i++, nonces.length - 1)], linked: true }) };
    }) as unknown as typeof fetch;
  };
  const relayer = (replies: Array<DeliveredTx | Error>): AgentTxSigner & { sent: ChainMessage[][] } => {
    const sent: ChainMessage[][] = [];
    return {
      address: RELAYER,
      sent,
      async signAndBroadcast(messages) {
        sent.push([...messages]);
        const r = replies[Math.min(sent.length - 1, replies.length - 1)];
        if (r instanceof Error) throw r;
        return r;
      },
    };
  };
  const input = { rest: "https://rest.test", chainId: "qorechain-diana", owner: OWNER, agentKey, to: A, valueWei: 500_000_000_000_000_000n, data: DATA, gasLimit: 100_000 };

  it("signs the v2 digest with the key's own nonce and lets the relayer send it", async () => {
    const r = relayer([byId("within-cap").txResponse]);
    const out = await executeAsAgent({ ...input, relayer: r, fetch: nonceFetch(["4"]) });
    assert.equal(out.success, true);
    assert.equal(out.nonce, 4n);
    assert.equal(out.txHash, byId("within-cap").txResponse.txhash);
    const m = r.sent[0][0];
    assert.equal(m.typeUrl, "/qorechain.abstractaccount.v1.MsgExecuteEVM");
    const v = m.value as { relayer: string; account: string; scheme: string; to: string; value: string; gasLimit: bigint; nonce: bigint; signature: Uint8Array; data: Uint8Array };
    assert.deepEqual([v.relayer, v.account, v.scheme, v.to, v.value, v.gasLimit, v.nonce], [RELAYER, OWNER, "ed25519", A, "500000000000000000", 100000n, 4n]);
    const digest = evmAuthSignBytesV2({ chainId: "qorechain-diana", account: OWNER, pubkey: pub, to: A, value: "500000000000000000", data: v.data, nonce: 4n, gasLimit: 100_000 });
    assert.ok(verify(null, digest, publicKey, v.signature));
  });

  it("returns a refusal in a code-0 transaction as success=false", async () => {
    const out = await executeAsAgent({ ...input, relayer: relayer([byId("over-daily-cap").txResponse]), fetch: nonceFetch(["3"]) });
    assert.equal(out.success, false);
    assert.equal(out.error?.kind, "limit");
  });

  it("re-reads a stale nonce and retries once, then gives up", async () => {
    const stale = Object.assign(new Error("authenticator signature replay binding mismatch"), { code: 11, codespace: "abstractaccount" });
    const r = relayer([stale, byId("within-cap").txResponse]);
    const out = await executeAsAgent({ ...input, relayer: r, fetch: nonceFetch(["4", "5"]) });
    assert.equal(out.nonce, 5n);
    assert.equal(r.sent.length, 2);
    const twice = relayer([stale]);
    await assert.rejects(executeAsAgent({ ...input, relayer: twice, fetch: nonceFetch(["4", "5"]) }), (e: unknown) => e instanceof AgentError && e.kind === "stale-nonce");
    assert.equal(twice.sent.length, 2);
  });

  it("throws on other rejections and on bad input", async () => {
    const funds = Object.assign(new Error("insufficient funds"), { code: 5, codespace: "sdk" });
    const r = relayer([funds]);
    await assert.rejects(executeAsAgent({ ...input, relayer: r, fetch: nonceFetch(["4"]) }), (e: unknown) => e instanceof AgentError && e.kind === "chain");
    assert.equal(r.sent.length, 1);
    await assert.rejects(executeAsAgent({ ...input, to: "0x12", relayer: r }), /not a 0x contract address/);
    await assert.rejects(executeAsAgent({ ...input, gasLimit: 0, relayer: r }), /gas limit/);
    await assert.rejects(executeAsAgent({ ...input, data: "0xabc", relayer: r, fetch: nonceFetch(["4"]) }), /not hex/);
  });
});
