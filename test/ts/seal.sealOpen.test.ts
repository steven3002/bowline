import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import {
  QoreSealError,
  envelopeSize,
  envelopeToText,
  parseEnvelope,
  signRecipientCard,
  type RecipientCard,
} from "@qorechain/qoreseal";
import { deriveUnifiedAccount, generateMnemonic, type UnifiedAccount } from "@qorechain/sdk";
import { hexToBytes, type Hex } from "viem";
import { keysFromKeyFile, sealKeyFileFromMnemonic, sealKeyFileText, type SealKeyFile } from "../../src/seal/keyFile.js";
import { NOT_FOR_YOU_MESSAGE, NOT_SEALED_MESSAGE, openWithKeyFile, sealTo } from "../../src/seal/sealOpen.js";

const CHAIN = "qorechain-diana";
const REST = "http://rest.test";
const PURPOSE = "bowline-test/v1";
const MNEMONIC = generateMnemonic();
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

interface Party {
  account: UnifiedAccount;
  keyFile: SealKeyFile;
  card: RecipientCard;
}

/** A stand-in for the chain's REST API: each account's ML-DSA-87 and ML-KEM-1024 keys. */
const chain = new Map<string, { pq: Uint8Array; kem: Uint8Array }>();
const fakeFetch = (async (url: string) => {
  const m = url.match(/\/qorechain\/pqc\/v1\/(account|kem)\/([^/?]+)$/);
  const entry = m ? chain.get(decodeURIComponent(m[2])) : undefined;
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
  if (!m) return { ok: false, status: 404, json: async () => ({}) };
  if (m[1] === "account") {
    return json(entry ? { found: true, account: { address: m[2], public_key: b64(entry.pq), algorithm_id: 1, key_type: "hybrid", possession_proven: true } } : { found: false, account: null });
  }
  return json(entry ? { found: true, key: { address: m[2], algorithm_id: 2, algorithm_name: "mlkem1024", public_key: b64(entry.kem), registered_height: "7" } } : { found: false, key: null });
}) as unknown as typeof fetch;

async function party(index: number, register = true): Promise<Party> {
  const account = await deriveUnifiedAccount(MNEMONIC, index);
  const keyFile = sealKeyFileFromMnemonic({ mnemonic: MNEMONIC, address: account.cosmos, chainId: CHAIN, index });
  const keys = keysFromKeyFile(keyFile);
  const card = signRecipientCard({
    chainId: CHAIN,
    address: account.cosmos,
    keys,
    classicalKey: { type: "eth_secp256k1", privateKey: hexToBytes(account.privateKey as Hex), publicKey: hexToBytes(account.publicKey as Hex) },
    pqKey: { secretKey: account.pqc.secretKey },
    issuedAt: "2026-11-30T12:00:00Z",
  });
  if (register) chain.set(account.cosmos, { pq: account.pqc.publicKey, kem: keys.mlkemPublicKey });
  return { account, keyFile, card };
}

const refused = (fn: () => unknown, code: string, pattern: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof QoreSealError && e.code === code && pattern.test(e.message));
const refusedAsync = (p: Promise<unknown>, code: string, pattern: RegExp) =>
  assert.rejects(p, (e: unknown) => e instanceof QoreSealError && e.code === code && pattern.test(e.message));

let alice: Party;
let bob: Party;
let eve: Party;
const text = new TextEncoder().encode("Transcript of records, 2026");
const seal = (recipients: Party[], extra: Partial<Parameters<typeof sealTo>[0]> = {}) =>
  sealTo({
    rest: REST,
    chainId: CHAIN,
    purpose: PURPOSE,
    recipients: recipients.map((p) => ({ address: p.account.cosmos, card: p.card })),
    plaintext: text,
    maxBytes: 5 * 1024 * 1024,
    fetch: fakeFetch as never,
    ...extra,
  });
const openAs = (p: Party, envelope: Uint8Array | string, extra: object = {}) =>
  openWithKeyFile({ chainId: CHAIN, purpose: PURPOSE, envelope, keyFile: p.keyFile, ...extra });

before(async () => {
  alice = await party(0);
  bob = await party(1);
  eve = await party(2);
});

describe("sealTo and openWithKeyFile", () => {
  it("seals in hybrid mode to one recipient, who opens it with the key file", async () => {
    const envelope = await seal([alice]);
    assert.equal(parseEnvelope(envelope).mode, "hybrid");
    assert.equal(envelope.length, envelopeSize({ recipients: 1, plaintextLength: text.length }));
    assert.deepEqual(openAs(alice, envelope), text);
    assert.deepEqual(openAs(alice, envelopeToText(envelope)), text);
    assert.deepEqual(openWithKeyFile({ chainId: CHAIN, purpose: PURPOSE, envelope, keyFile: sealKeyFileText(alice.keyFile) }), text);
  });

  it("seals one envelope to two recipients; each opens it with their own key file", async () => {
    const envelope = await seal([alice, bob]);
    assert.equal(envelope.length, envelopeSize({ recipients: 2, plaintextLength: text.length }));
    assert.deepEqual(openAs(alice, envelope), text);
    assert.deepEqual(openAs(bob, envelope), text);
  });

  it("refuses another account's key file with the plain message", async () => {
    const envelope = await seal([alice, bob]);
    refused(() => openAs(eve, envelope), "NOT_A_RECIPIENT", new RegExp(NOT_FOR_YOU_MESSAGE.replace(/[.?']/g, ".")));
  });

  it("refuses a changed envelope: one flipped payload byte, or a flipped key-wrap byte", async () => {
    const envelope = await seal([alice]);
    const payload = envelope.slice();
    payload[payload.length - 20] ^= 0x01;
    refused(() => openAs(alice, payload), "DECRYPTION_FAILED", /changed or isn't for you/);
    const wrapped = envelope.slice();
    wrapped[28 + 16 + 1568 + 32 + 3] ^= 0x01;
    refused(() => openAs(alice, wrapped), "DECRYPTION_FAILED", /changed or isn't for you/);
  });

  it("binds the purpose: an envelope sealed for one app does not open as another's", async () => {
    const envelope = await seal([alice]);
    refused(() => openWithKeyFile({ chainId: CHAIN, purpose: "other-app/v1", envelope, keyFile: alice.keyFile }), "DECRYPTION_FAILED", /isn't for you/);
  });

  it("refuses input that is not a sealed file", () => {
    refused(() => openAs(alice, new Uint8Array(100)), "MALFORMED_ENVELOPE", new RegExp(NOT_SEALED_MESSAGE));
    refused(() => openAs(alice, "hello"), "MALFORMED_ENVELOPE", new RegExp(NOT_SEALED_MESSAGE));
  });

  it("applies the caller's size limit when sealing and, when asked, when opening", async () => {
    await refusedAsync(seal([alice], { maxBytes: text.length - 1 }), "INVALID_ARGUMENT", /limit is/);
    const envelope = await seal([alice], { maxBytes: text.length });
    refused(() => openAs(alice, envelope, { maxBytes: text.length - 1 }), "INVALID_ARGUMENT", /larger than/);
    assert.deepEqual(openAs(alice, envelope, { maxBytes: text.length }), text);
    await refusedAsync(seal([alice], { maxBytes: 0 }), "INVALID_ARGUMENT", /maxBytes/);
  });

  it("requires a purpose of the form <app>/v<n>", async () => {
    for (const purpose of ["testamur", "testamur/v0", "test amur/v1", "/v1"]) {
      await refusedAsync(seal([alice], { purpose }), "INVALID_ARGUMENT", /<app>\/v1/);
    }
  });

  it("refuses a missing card, a card for another key, and an account with no key on chain", async () => {
    await refusedAsync(seal([alice], { recipients: [{ address: alice.account.cosmos, card: undefined as unknown as RecipientCard }] }), "RECIPIENT_NEEDS_X25519", /No card/);
    await refusedAsync(seal([alice], { recipients: [{ address: alice.account.cosmos, card: bob.card }] }), "CARD_INVALID", /card is for/);
    const stranger = await party(3, false);
    await refusedAsync(seal([stranger]), "KEM_KEY_NOT_REGISTERED", /has not published a KEM key/);
    await refusedAsync(seal([]), "INVALID_ARGUMENT", /at least one recipient/);
  });

  it("refuses an old card after the account registers a new key (rotation)", async () => {
    const rotated = await party(4);
    const next = sealKeyFileFromMnemonic({ mnemonic: MNEMONIC, address: rotated.account.cosmos, chainId: CHAIN, index: 40 });
    chain.set(rotated.account.cosmos, { pq: rotated.account.pqc.publicKey, kem: keysFromKeyFile(next).mlkemPublicKey });
    await refusedAsync(seal([rotated]), "CARD_INVALID", /different ML-KEM-1024 key/);
  });

  it("refuses a key file for another chain", async () => {
    const envelope = await seal([alice]);
    refused(() => openWithKeyFile({ chainId: "qorechain-other", purpose: PURPOSE, envelope, keyFile: alice.keyFile }), "INVALID_ARGUMENT", /for chain qorechain-diana/);
  });
});
