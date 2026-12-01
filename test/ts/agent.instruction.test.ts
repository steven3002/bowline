import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MessageSignature } from "@qorechain/qoresign";
import { approvalText } from "../../src/approval/text.js";
import { AgentError } from "../../src/agent/errors.js";
import { checkInstruction, type ChainVerifier } from "../../src/agent/instruction.js";

const NOW = 1_796_000_000;
const SIGNER_QOR = "qor1e3my0se88aruduhv0d5hyscvsahg9048vy4yku";
const SIGNER_EVM = "0xcC7647C3273F47C6F2Ec7B6972430C876e82BEA7";
const SIG: MessageSignature = {
  signatureType: "ml-dsa-87-hybrid",
  classical: { keyType: "eth_secp256k1", publicKey: "AA==", signature: "AA==" },
  pq: { algorithmId: 1, signature: "AA==" },
};
const text = (expiry: number, action = "pause") => approvalText("myapp-v1", action, [{ kind: "uint256", value: 7n }, String(expiry)]);

function verifier(result: { possessionProven: boolean } | Error) {
  const calls: Parameters<ChainVerifier>[0][] = [];
  const verify: ChainVerifier = async (opts) => {
    calls.push(opts);
    if (result instanceof Error) throw result;
    return result;
  };
  return { calls, verify };
}

const base = (t: string, verify: ChainVerifier) => ({
  rest: "https://rest.test", chainId: "qorechain-diana", signer: SIGNER_EVM, text: t, signature: SIG, app: "myapp-v1", action: "pause", nowUnix: NOW, verify,
});
const refusal = (kind: string, re: RegExp) => (e: unknown) => e instanceof AgentError && e.kind === kind && re.test(e.message);

describe("agent instruction checks", () => {
  it("accepts a valid instruction and asks the chain about the qor1 signer", async () => {
    const v = verifier({ possessionProven: true });
    const t = text(NOW + 60);
    const out = await checkInstruction(base(t, v.verify));
    assert.deepEqual(out, { signer: SIGNER_QOR, app: "myapp-v1", action: "pause", fields: ["7", String(NOW + 60)], expiryUnix: BigInt(NOW + 60) });
    assert.equal(v.calls.length, 1);
    assert.equal(v.calls[0].signer, SIGNER_QOR);
    assert.equal(v.calls[0].data, t);
    assert.equal(v.calls[0].chainId, "qorechain-diana");
    assert.equal(v.calls[0].requirePq, true);
  });

  it("reads the expiry from the position the caller names", async () => {
    const t = approvalText("myapp-v1", "pause", [String(NOW + 60), "nonce-1"]);
    const out = await checkInstruction({ ...base(t, verifier({ possessionProven: true }).verify), expiryIndex: 0 });
    assert.equal(out.expiryUnix, BigInt(NOW + 60));
    await assert.rejects(checkInstruction(base(t, verifier({ possessionProven: true }).verify)), refusal("invalid-input", /no Unix-seconds expiry/));
  });

  it("refuses a signature the chain check rejects, and a key without proof of possession", async () => {
    await assert.rejects(checkInstruction(base(text(NOW + 60), verifier(new Error("BAD_SIGNATURE")).verify)), refusal("not-allowed", /does not check out/));
    await assert.rejects(checkInstruction(base(text(NOW + 60), verifier({ possessionProven: false }).verify)), refusal("not-allowed", /no proof of possession/));
  });

  it("refuses another app, another action and another chain id", async () => {
    const ok = verifier({ possessionProven: true }).verify;
    await assert.rejects(checkInstruction({ ...base(text(NOW + 60), ok), app: "otherapp-v1" }), refusal("not-allowed", /is for "myapp-v1"/));
    await assert.rejects(checkInstruction(base(text(NOW + 60, "resume"), ok)), refusal("not-allowed", /is "resume", not "pause"/));
    const other = text(NOW + 60).replace("|9800|", "|9801|");
    await assert.rejects(checkInstruction(base(other, ok)), refusal("not-allowed", /chain 9801/));
  });

  it("refuses an expired instruction, the expiry second included", async () => {
    const ok = verifier({ possessionProven: true }).verify;
    await assert.rejects(checkInstruction(base(text(NOW), ok)), refusal("expired", /has expired/));
    await assert.rejects(checkInstruction(base(text(NOW - 1), ok)), refusal("expired", /has expired/));
  });

  it("refuses malformed input before asking the chain", async () => {
    const v = verifier({ possessionProven: true });
    await assert.rejects(checkInstruction(base("qorechain-x|pause|9800|1", v.verify)), /qorechain-/);
    await assert.rejects(checkInstruction(base("", v.verify)));
    await assert.rejects(checkInstruction({ ...base(text(NOW + 60), v.verify), signer: "nobody" }), refusal("invalid-input", /not an account address/));
    assert.equal(v.calls.length, 0);
    await assert.rejects(checkInstruction(base("myapp-v1|pause|9800", v.verify)), refusal("invalid-input", /too few fields/));
  });
});
