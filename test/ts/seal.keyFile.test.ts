import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { QoreSealError, deriveSealKeys, sealSeedFromMnemonic, toHex, verifyRecipientCard } from "@qorechain/qoreseal";
import { deriveUnifiedAccount, generateMnemonic } from "@qorechain/sdk";
import {
  keysFromKeyFile,
  parseSealKeyFile,
  sealKeyFileFromMnemonic,
  sealKeyFileFromSeed,
  sealKeyFileName,
  sealKeyFileText,
  type SealKeyFile,
} from "../../src/seal/keyFile.js";
import { SealRegistrationError, registerSealKey } from "../../src/seal/register.js";

const CHAIN = "qorechain-diana";
const MNEMONIC = generateMnemonic();

const refused = (fn: () => unknown, code: string, pattern: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof QoreSealError && e.code === code && pattern.test(e.message));

async function fileFor(index: number): Promise<SealKeyFile> {
  const account = await deriveUnifiedAccount(MNEMONIC, index);
  return sealKeyFileFromMnemonic({ mnemonic: MNEMONIC, address: account.cosmos, chainId: CHAIN, index });
}

describe("seal key file: round trip", () => {
  for (const index of [0, 1]) {
    it(`index ${index}: the file's keys equal deriveSealKeys byte for byte after a JSON round trip`, async () => {
      const file = await fileFor(index);
      const back = parseSealKeyFile(sealKeyFileText(file));
      assert.deepEqual(back, file);
      const fromFile = keysFromKeyFile(back);
      const direct = deriveSealKeys({ mnemonic: MNEMONIC, index });
      for (const k of ["seed", "mlkemPublicKey", "mlkemSecretKey", "x25519PublicKey", "x25519SecretKey"] as const) {
        assert.deepEqual(fromFile[k], direct[k], k);
      }
      assert.equal(fromFile.mlkemPublicKey.length, 1568);
      assert.equal(back.seed, toHex(sealSeedFromMnemonic({ mnemonic: MNEMONIC, index })));
    });
  }

  it("gives different keys for index 0 and index 1, and the same keys for the same index", async () => {
    const [a, b, a2] = [await fileFor(0), await fileFor(1), await fileFor(0)];
    assert.notEqual(a.seed, b.seed);
    assert.equal(a.seed, a2.seed);
  });

  it("holds exactly kind, version, address, chainId, index and seed, never the mnemonic", async () => {
    const text = sealKeyFileText(await fileFor(0));
    assert.deepEqual(Object.keys(JSON.parse(text)), ["kind", "version", "address", "chainId", "index", "seed"]);
    assert.equal(text.includes(MNEMONIC), false);
    assert.equal(text.includes(MNEMONIC.split(" ").slice(0, 3).join(" ")), false);
    assert.match(text, /"kind": "bowline-seal-key"/);
    assert.match(text, /"version": 1/);
  });

  it("names the file <qor1 address>.sealkey.json and stores the qor1 form of a 0x address", async () => {
    const account = await deriveUnifiedAccount(MNEMONIC, 0);
    assert.equal(sealKeyFileName(account.evm), `${account.cosmos}.sealkey.json`);
    const file = sealKeyFileFromSeed({ address: account.evm, chainId: CHAIN, index: 0, seed: new Uint8Array(32).fill(7) });
    assert.equal(file.address, account.cosmos);
  });
});

describe("seal key file: refusals", () => {
  it("refuses a file that carries any other field, such as a mnemonic", async () => {
    const file = await fileFor(0);
    refused(() => parseSealKeyFile({ ...file, mnemonic: "words" }), "INVALID_KEY", /also has mnemonic/);
  });

  it("refuses the wrong kind, an unknown version, non-JSON and non-objects", async () => {
    const file = await fileFor(0);
    refused(() => parseSealKeyFile({ ...file, kind: "qoreseal-key" }), "INVALID_KEY", /kind/);
    refused(() => parseSealKeyFile({ ...file, version: 2 }), "INVALID_KEY", /version 2/);
    refused(() => parseSealKeyFile("not json"), "INVALID_KEY", /not JSON/);
    refused(() => parseSealKeyFile([] as unknown as object), "INVALID_KEY", /not a key file/);
  });

  it("refuses a bad seed, address, chain id or index", async () => {
    const file = await fileFor(0);
    refused(() => parseSealKeyFile({ ...file, seed: file.seed.toUpperCase() }), "INVALID_KEY", /64 lowercase hex/);
    refused(() => parseSealKeyFile({ ...file, seed: file.seed.slice(2) }), "INVALID_KEY", /64 lowercase hex/);
    refused(() => parseSealKeyFile({ ...file, address: "cosmos1abc" }), "INVALID_KEY", /not a QoreChain address/);
    const evm = (await deriveUnifiedAccount(MNEMONIC, 0)).evm;
    refused(() => parseSealKeyFile({ ...file, address: evm }), "INVALID_KEY", /qor1 form/);
    refused(() => parseSealKeyFile({ ...file, chainId: "bad chain" }), "INVALID_KEY", /chain id/);
    for (const index of [-1, 1.5, 2 ** 31, "0"]) {
      refused(() => parseSealKeyFile({ ...file, index: index as number }), "INVALID_KEY", /index/);
    }
    refused(() => sealKeyFileFromSeed({ address: file.address, chainId: CHAIN, index: 0, seed: new Uint8Array(31) }), "INVALID_KEY", /32 bytes/);
  });

  it("refuses a file for another chain or another account when asked to check", async () => {
    const file = await fileFor(0);
    const other = await deriveUnifiedAccount(MNEMONIC, 1);
    refused(() => parseSealKeyFile(file, { chainId: "qorechain-mainnet" }), "INVALID_ARGUMENT", /for chain qorechain-diana/);
    refused(() => parseSealKeyFile(file, { address: other.evm }), "INVALID_ARGUMENT", /belongs to/);
    assert.equal(parseSealKeyFile(file, { address: file.address, chainId: CHAIN }).address, file.address);
  });
});

describe("registerSealKey (Node): key file and card, against a stand-in chain", () => {
  const REST = "http://rest.test";
  const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

  function standIn(state: { pq?: Uint8Array; kem?: Uint8Array }, refuse?: { code: number; codespace: string }) {
    const sent: Uint8Array[] = [];
    const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    const fetchImpl = (async (url: string) => {
      if (url.endsWith("/qorechain/pqc/v1/protocol_features")) return json({ features: [{ name: "pqc-sign-bytes-v2", enabled: true }] });
      if (url.includes("/cosmos/auth/v1beta1/accounts/")) return json({ account: { account_number: "12", sequence: String(sent.length) } });
      if (url.includes("/qorechain/pqc/v1/account/")) {
        return json(state.pq ? { found: true, account: { public_key: b64(state.pq), algorithm_id: 1, key_type: "hybrid", possession_proven: true } } : { found: false });
      }
      if (url.includes("/qorechain/pqc/v1/kem/")) {
        return json(state.kem ? { found: true, key: { algorithm_id: 2, public_key: b64(state.kem), registered_height: "9" } } : { found: false, key: null });
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }) as unknown as typeof fetch;
    const transport = {
      async broadcastTx(tx: Uint8Array) {
        sent.push(tx);
        if (refuse) return { code: refuse.code, codespace: refuse.codespace, transactionHash: `TX${sent.length}`, rawLog: "refused" };
        return { code: 0, transactionHash: `TX${sent.length}` };
      },
    };
    return { sent, fetchImpl, transport };
  }
  const contains = (tx: Uint8Array, part: Uint8Array) => Buffer.from(tx).indexOf(Buffer.from(part)) >= 0;

  it("registers ML-DSA-87 first, then the ML-KEM key of seal index = account index, and returns a card that verifies", async () => {
    const account = await deriveUnifiedAccount(MNEMONIC, 1);
    const expectedKem = deriveSealKeys({ mnemonic: MNEMONIC, index: 1 }).mlkemPublicKey;
    const state: { pq?: Uint8Array; kem?: Uint8Array } = {};
    const s = standIn(state);
    const transport = {
      async broadcastTx(tx: Uint8Array) {
        const r = await s.transport.broadcastTx(tx);
        if (s.sent.length === 1) state.pq = account.pqc.publicKey;
        if (s.sent.length === 2) state.kem = expectedKem;
        return r;
      },
    };
    const out = await registerSealKey({ mnemonic: MNEMONIC, accountIndex: 1, expectedAddress: account.evm, chainId: CHAIN, rest: REST, transport, fetch: s.fetchImpl as never, issuedAt: "2026-11-30T12:00:00Z" });
    assert.equal(s.sent.length, 2);
    assert.ok(contains(s.sent[0], account.pqc.publicKey), "the first transaction registers the ML-DSA-87 key");
    assert.ok(contains(s.sent[1], expectedKem), "the second transaction registers the ML-KEM-1024 key of index 1");
    assert.deepEqual([out.pqcTxHash, out.kemTxHash], ["TX1", "TX2"]);
    assert.equal(out.address, account.cosmos);
    assert.equal(out.keyFile.index, 1);
    assert.deepEqual(keysFromKeyFile(out.keyFile).mlkemPublicKey, expectedKem);
    assert.equal(out.card.signature.classical.keyType, "eth_secp256k1");
    verifyRecipientCard({ card: out.card, chainId: CHAIN, address: account.cosmos, pqPublicKey: account.pqc.publicKey, mlkemPublicKey: expectedKem });
    assert.equal(JSON.stringify(out).includes(MNEMONIC), false);
  });

  it("sends nothing when both keys are already registered", async () => {
    const account = await deriveUnifiedAccount(MNEMONIC, 0);
    const s = standIn({ pq: account.pqc.publicKey, kem: deriveSealKeys({ mnemonic: MNEMONIC, index: 0 }).mlkemPublicKey });
    const out = await registerSealKey({ mnemonic: MNEMONIC, chainId: CHAIN, rest: REST, transport: s.transport, fetch: s.fetchImpl as never });
    assert.equal(s.sent.length, 0);
    assert.equal(out.pqcTxHash, undefined);
    assert.equal(out.kemTxHash, undefined);
    assert.equal(out.keyFile.index, 0);
  });

  it("rotates to an explicit seal index", async () => {
    const account = await deriveUnifiedAccount(MNEMONIC, 0);
    const next = deriveSealKeys({ mnemonic: MNEMONIC, index: 7 }).mlkemPublicKey;
    const state = { pq: account.pqc.publicKey, kem: deriveSealKeys({ mnemonic: MNEMONIC, index: 0 }).mlkemPublicKey };
    const s = standIn(state);
    const transport = { async broadcastTx(tx: Uint8Array) { const r = await s.transport.broadcastTx(tx); state.kem = next; return r; } };
    const out = await registerSealKey({ mnemonic: MNEMONIC, sealIndex: 7, chainId: CHAIN, rest: REST, transport, fetch: s.fetchImpl as never });
    assert.equal(s.sent.length, 1);
    assert.ok(contains(s.sent[0], next));
    assert.equal(out.keyFile.index, 7);
  });

  it("stops before any request when the mnemonic gives another address than QoreX shows", async () => {
    const other = await deriveUnifiedAccount(MNEMONIC, 1);
    const s = standIn({});
    await assert.rejects(
      registerSealKey({ mnemonic: MNEMONIC, expectedAddress: other.cosmos, chainId: CHAIN, rest: REST, transport: s.transport, fetch: s.fetchImpl as never }),
      (e: unknown) => e instanceof QoreSealError && e.code === "INVALID_ARGUMENT" && /not qor1/.test(e.message),
    );
    assert.equal(s.sent.length, 0);
  });

  it("reports the chain's refusal in plain English, and a different ML-DSA-87 key on chain", async () => {
    const account = await deriveUnifiedAccount(MNEMONIC, 0);
    const s = standIn({ pq: account.pqc.publicKey }, { code: 254, codespace: "pqc" });
    await assert.rejects(
      registerSealKey({ mnemonic: MNEMONIC, chainId: CHAIN, rest: REST, transport: s.transport, fetch: s.fetchImpl as never }),
      (e: unknown) => e instanceof SealRegistrationError && e.step === "kem-key" && e.code === 254 && /needs a registered post-quantum signature key/.test(e.message),
    );
    const s2 = standIn({ pq: (await deriveUnifiedAccount(MNEMONIC, 1)).pqc.publicKey });
    await assert.rejects(
      registerSealKey({ mnemonic: MNEMONIC, chainId: CHAIN, rest: REST, transport: s2.transport, fetch: s2.fetchImpl as never }),
      (e: unknown) => e instanceof SealRegistrationError && e.step === "pqc-key" && /different ML-DSA-87 key/.test(e.message),
    );
    assert.equal(s2.sent.length, 0);
  });
});
