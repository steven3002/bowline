import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { describe, it } from "node:test";
import { verifyAuthenticatorLinkProof } from "@qorechain/sdk";
import { AgentError } from "../../src/agent/errors.js";
import { MAX_LINK_TTL_SECONDS, checkAgentRule, linkAgent, type AgentTxSigner } from "../../src/agent/link.js";
import type { ChainMessage } from "../../src/agent/result.js";

const NOW = 1_796_000_000;
const OWNER = "qor1e3my0se88aruduhv0d5hyscvsahg9048vy4yku";
const CONTRACT = "0x2Db815E43D479107e723Be424a8cd1F41B88eC70";
const RULE = { contract: CONTRACT, selectors: ["0x0C11DEDD"], perTxUqor: 1_000_000n, dailyUqor: 2_000_000n, expiryUnix: NOW + 3600, nowUnix: NOW };

function agentKey() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x as string, "base64url");
  return {
    publicKey: new Uint8Array(raw),
    async signMessage(m: Uint8Array) {
      return { signature: new Uint8Array(sign(null, m, privateKey)) };
    },
  };
}

const configFetch = (enabled: boolean) =>
  (async (url: string) => {
    assert.match(url, /\/qorechain\/abstractaccount\/v1\/config$/);
    return { ok: true, status: 200, json: async () => ({ config: { enabled } }) };
  }) as unknown as typeof fetch;

function recordingOwner(result: object | Error): AgentTxSigner & { sent: ChainMessage[][] } {
  const sent: ChainMessage[][] = [];
  return {
    address: OWNER,
    sent,
    async signAndBroadcast(messages) {
      sent.push([...messages]);
      if (result instanceof Error) throw result;
      return { code: 0, transactionHash: "AB", ...result };
    },
  };
}

const refused = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof AgentError && e.kind === "invalid-input" && pattern.test(e.message));

describe("agent link: rule checks", () => {
  it("builds lowercase allowedEvmCalls from the contract and selectors", () => {
    const r = checkAgentRule({ ...RULE, selectors: ["0x0C11DEDD", "0x0c11dedd", "0x4019850a"] });
    assert.deepEqual(r.allowedEvmCalls, [
      "0x2db815e43d479107e723be424a8cd1f41b88ec70/0x0c11dedd",
      "0x2db815e43d479107e723be424a8cd1f41b88ec70/0x4019850a",
    ]);
    assert.equal(r.perTx, 1_000_000n);
    assert.equal(r.daily, 2_000_000n);
  });

  it("refuses a disabled rule, a rule without limits and a per-transaction limit above the daily one", () => {
    refused(() => checkAgentRule({ ...RULE, enabled: false }), /disabled rule/);
    refused(() => checkAgentRule({ ...RULE, perTxUqor: 0 }), /limit above zero/);
    refused(() => checkAgentRule({ ...RULE, dailyUqor: 0 }), /limit above zero/);
    refused(() => checkAgentRule({ ...RULE, perTxUqor: -1 }), /negative/);
    refused(() => checkAgentRule({ ...RULE, perTxUqor: 3_000_000n }), /above the daily/);
  });

  it("refuses any permission other than evm", () => {
    for (const permissions of [["send"], ["all"], ["evm", "send"], []]) {
      refused(() => checkAgentRule({ ...RULE, permissions }), /only the "evm" permission/);
    }
  });

  it("refuses an empty or malformed call list and a bad contract address", () => {
    refused(() => checkAgentRule({ ...RULE, selectors: [] }), /at least one function selector/);
    refused(() => checkAgentRule({ ...RULE, selectors: ["0x0c11de"] }), /not a function selector/);
    refused(() => checkAgentRule({ ...RULE, contract: "0x1234" }), /not a 0x contract address/);
  });

  it("accepts an expiry exactly 30 days out and refuses one second more or one in the past", () => {
    assert.equal(MAX_LINK_TTL_SECONDS, 30 * 24 * 3600);
    assert.equal(checkAgentRule({ ...RULE, expiryUnix: NOW + MAX_LINK_TTL_SECONDS }).expiryUnix, BigInt(NOW + MAX_LINK_TTL_SECONDS));
    refused(() => checkAgentRule({ ...RULE, expiryUnix: NOW + MAX_LINK_TTL_SECONDS + 1 }), /more than 30 days/);
    refused(() => checkAgentRule({ ...RULE, expiryUnix: NOW }), /in the future/);
  });
});

describe("agent link: linkAgent", () => {
  it("sends the rule and the link in one owner-signed transaction with a valid possession proof", async () => {
    const key = agentKey();
    const owner = recordingOwner({ transactionHash: "9DF5" });
    const res = await linkAgent({ ...RULE, rest: "https://rest.test", chainId: "qorechain-diana", owner, agentKey: key, fetch: configFetch(true) });
    assert.equal(res.txHash, "9DF5");
    assert.equal(owner.sent.length, 1);
    const [update, register] = owner.sent[0];
    assert.equal(update.typeUrl, "/qorechain.abstractaccount.v1.MsgUpdateSpendingRules");
    assert.equal(register.typeUrl, "/qorechain.abstractaccount.v1.MsgRegisterAuthenticator");
    const u = update.value as { rules: Array<Record<string, unknown>> };
    assert.equal(u.rules.length, 1);
    assert.deepEqual(
      { enabled: u.rules[0].enabled, perTx: u.rules[0].perTxLimit, daily: u.rules[0].dailyLimit, denoms: u.rules[0].allowedDenoms, calls: u.rules[0].allowedEvmCalls },
      { enabled: true, perTx: "1000000", daily: "2000000", denoms: ["uqor"], calls: ["0x2db815e43d479107e723be424a8cd1f41b88ec70/0x0c11dedd"] },
    );
    const r = register.value as { permissions: string[]; scheme: string; pubkey: Uint8Array; possessionProof: Uint8Array; expiryUnix: string };
    assert.deepEqual(r.permissions, ["evm"]);
    assert.equal(r.expiryUnix, String(NOW + 3600));
    assert.ok(verifyAuthenticatorLinkProof({ chainId: "qorechain-diana", account: OWNER, scheme: "ed25519", pubkey: r.pubkey, possessionProof: r.possessionProof }));
  });

  it("stops before signing when agents are switched off", async () => {
    const owner = recordingOwner({});
    await assert.rejects(
      linkAgent({ ...RULE, rest: "https://rest.test", chainId: "qorechain-diana", owner, agentKey: agentKey(), fetch: configFetch(false) }),
      (e: unknown) => e instanceof AgentError && e.kind === "disabled" && e.code === 9,
    );
    assert.equal(owner.sent.length, 0);
  });

  it("turns a refused link into a plain error", async () => {
    const owner = recordingOwner(Object.assign(new Error("failed to execute message; message index: 1: authenticator TTL 720h59m56s exceeds maximum 720h0m0s"), { code: 1 }));
    await assert.rejects(
      linkAgent({ ...RULE, rest: "https://rest.test", chainId: "qorechain-diana", owner, agentKey: agentKey(), fetch: configFetch(true) }),
      (e: unknown) => e instanceof AgentError && e.kind === "chain" && /exceeds maximum/.test(e.message),
    );
  });
});
