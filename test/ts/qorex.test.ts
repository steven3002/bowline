import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { artifacts, network } from "hardhat";
import { mldsa87 } from "@qorechain/pqc";
import { messagePqSignBytes } from "@qorechain/qoresign";
import { stringToHex } from "viem";
import { detectQorex, type QorexNativeProvider } from "../../src/qorex/detect.js";
import { QorexError, mapQorexError } from "../../src/qorex/errors.js";
import { parseSignArbitraryResult, signText } from "../../src/qorex/signText.js";
import { sendNative } from "../../src/qorex/sendNative.js";
import { PrecompileInactiveError, keyStatus } from "../../src/precompiles/keyStatus.js";
import { createPreVerifiedSigner, installPqcMocks } from "../../src/testing/preVerified.js";

const CHAIN_ID = "qorechain-diana";
const SIGNER_QOR = "qor1ju2rkacaxnwmjyctspa3xkhxwkj6jc72k63kvn";
const SIGNER_HEX = "0x97143B771D34ddb9130b807b135Ae675A5a963CA";

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

describe("QoreX detection, errors, signing, native broadcast and keyStatus", async () => {
  it("detects absence, capabilities list, and app 1.2.0 fallback", () => {
    assert.deepEqual(detectQorex({}), {
      present: false,
      canSignText: false,
      canSendNative: false,
      capabilities: [],
    });

    const withCaps: QorexNativeProvider = {
      capabilities: ["signAndBroadcast", "signArbitrary"],
      enable: async () => {},
      getKey: async () => ({ bech32Address: SIGNER_QOR }),
    };
    assert.deepEqual(detectQorex({ qorex: { native: withCaps } }), {
      present: true,
      canSignText: true,
      canSendNative: true,
      capabilities: ["signAndBroadcast", "signArbitrary"],
    });

    const app120Fallback: QorexNativeProvider = {
      enable: async () => {},
      getKey: async () => ({ bech32Address: SIGNER_QOR }),
      signArbitrary: async () => ({}),
      signAndBroadcast: async () => ({ txHash: "0x", code: 0 }),
    };
    assert.deepEqual(detectQorex({ qorex: { native: app120Fallback } }), {
      present: true,
      canSignText: true,
      canSendNative: true,
      capabilities: [],
    });
  });

  it("maps error codes 4001, 4100 (pqc-key-missing & coin 118), 4200, and 4902", () => {
    const e4001 = mapQorexError({ code: 4001, message: "QoreX: signature rejected" });
    assert.equal(e4001.message, "You declined the signature in QoreX.");
    assert.equal(e4001.code, 4001);

    const eMissing = mapQorexError({ code: 4100, reason: "pqc-key-missing", message: "no pqc key" });
    assert.equal(eMissing.message, "Send one transaction from QoreX first to register your post-quantum key.");

    const eCoin118 = mapQorexError({
      code: 4100,
      message: "QoreX: this account uses the QoreChain (coin 118) key and cannot send on QoreChain's EVM lane",
    });
    assert.match(eCoin118.message, /coin 118/i);
    assert.match(eCoin118.message, /coin 60/i);

    const e4200 = mapQorexError({ code: 4200, message: "QoreX: EVM method foo not yet supported" });
    assert.match(e4200.message, /not supported/i);

    const e4902 = mapQorexError({ code: 4902, message: "Unknown chain" });
    assert.match(e4902.message, /does not sign for this network/i);
  });

  it("parses a documented B3 signArbitrary object and rejects malformed signatures", async () => {
    const kp = mldsa87.keygen(new Uint8Array(32).fill(9));
    const text = "myapp/v1|attest|9800|1";
    const pqSig = mldsa87.sign(kp.secretKey, messagePqSignBytes(CHAIN_ID, text));
    const rawObj = {
      signatureType: "ml-dsa-87-hybrid",
      classical: { keyType: "eth_secp256k1", publicKey: "AAAA", signature: "BBBB" },
      pq: { algorithmId: 1, signature: toBase64(pqSig) },
    };

    const parsed = parseSignArbitraryResult(text, rawObj);
    assert.equal(parsed.pqSignature.length, 4627);
    assert.equal(parsed.text, text);

    let capturedSigner = "";
    const provider: QorexNativeProvider = {
      capabilities: ["signArbitrary"],
      enable: async () => {},
      getKey: async () => ({ bech32Address: SIGNER_QOR }),
      signArbitrary: async (_cid, signer) => {
        capturedSigner = signer;
        return rawObj;
      },
    };
    const signed = await signText({ chainId: CHAIN_ID, signer: SIGNER_HEX, text, native: provider });
    assert.equal(capturedSigner, SIGNER_QOR);
    assert.equal(signed.pqSignature.length, 4627);

    assert.throws(
      () => parseSignArbitraryResult(text, { pq: { algorithmId: 1, signature: toBase64(new Uint8Array(10)) } }),
      /4627/,
    );
    assert.throws(() => parseSignArbitraryResult(text, { signatureType: "secp256k1" }), /missing/i);
    await assert.rejects(
      signText({ chainId: CHAIN_ID, signer: SIGNER_QOR, text: "qorechain-reserved", native: provider }),
      /reserved prefix/i,
    );
  });

  it("validates sendNative memo limits and surfaces non-zero broadcast codes", async () => {
    const okProvider: QorexNativeProvider = {
      capabilities: ["signAndBroadcast"],
      enable: async () => {},
      getKey: async () => ({ bech32Address: SIGNER_QOR }),
      signAndBroadcast: async () => ({ txHash: "ABCDEF", code: 0, height: 123 }),
    };

    const res = await sendNative({
      chainId: CHAIN_ID,
      messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: new Uint8Array([1, 2, 3]) }],
      memo: "bench:memo-test",
      native: okProvider,
    });
    assert.deepEqual(res, { txHash: "ABCDEF", code: 0, height: 123 });

    await assert.rejects(
      sendNative({
        chainId: CHAIN_ID,
        messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: new Uint8Array([1]) }],
        memo: "x".repeat(257),
        native: okProvider,
      }),
      /256/,
    );

    const failProvider: QorexNativeProvider = {
      ...okProvider,
      signAndBroadcast: async () => ({ txHash: "DEAD", code: 5, rawLog: "insufficient funds" }),
    };
    await assert.rejects(
      sendNative({
        chainId: CHAIN_ID,
        messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: new Uint8Array([1]) }],
        native: failProvider,
      }),
      (err: unknown) => err instanceof QorexError && err.code === 5 && err.message.includes("5"),
    );
  });

  it("reads keyStatus from MockPQCKeyStatus and throws PrecompileInactiveError when inactive", async () => {
    const { viem, provider } = await network.create();
    const publicClient = await viem.getPublicClient();
    const [wallet] = await viem.getWalletClients();

    await assert.rejects(
      keyStatus(publicClient, wallet.account.address),
      (err: unknown) => err instanceof PrecompileInactiveError,
    );

    await installPqcMocks({ provider, artifacts });
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: new Uint8Array(32).fill(11),
    });

    const status = await keyStatus(publicClient, signer.signer);
    assert.equal(status.registered, true);
    assert.equal(status.algorithmId, 1);
    assert.equal(status.pubkey, signer.pubkeyHex);
    assert.equal(status.possessionProven, true);
  });

  it("preVerified round-trip accepts signed text and refuses changed text", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });
    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: new Uint8Array(32).fill(12),
    });

    const text = "verified/v1|pay|9800|42";
    const approval = await signer.sign(CHAIN_ID, text);
    const keyHash = await harness.read.verify([
      signer.signer,
      CHAIN_ID,
      stringToHex(text),
      approval.signatureHex,
    ]);
    assert.equal(keyHash, signer.keyHash);

    await viem.assertions.revertWithCustomError(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(`${text}-mutated`), approval.signatureHex]),
      harness,
      "BadSignature",
    );
  });
});
