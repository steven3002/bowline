import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { artifacts, network } from "hardhat";
import { stringToHex, toHex, type Hex } from "viem";
import {
  PQC_KEY_STATUS_ADDRESS,
  PQC_VERIFY_ADDRESS,
  createPreVerifiedSigner,
  createTestPqKey,
  installPqcMocks,
  signAndRegisterApproval,
} from "../../src/testing/preVerified.js";

const CHAIN_ID = "qorechain-diana";
const VALID_TEXT = "myapp/v1|attest|9800|0x0000000000000000000000000000000000000001|1|1795990000";

function seedOf(byte: number): Uint8Array {
  return new Uint8Array(32).fill(byte);
}

describe("PQApproval", async () => {
  it("accepts a valid ML-DSA-87 approval and returns keccak256(pubkey)", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(1),
    });

    const approval = await signer.sign(CHAIN_ID, VALID_TEXT);
    const keyHash = await harness.read.verify([
      signer.signer,
      CHAIN_ID,
      stringToHex(VALID_TEXT),
      approval.signatureHex,
    ]);
    assert.equal(keyHash, signer.keyHash);
  });

  it("reverts BadSignature on wrong text", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(2),
    });

    const approval = await signer.sign(CHAIN_ID, VALID_TEXT);
    const tampered = `${VALID_TEXT}!`;
    await viem.assertions.revertWithCustomError(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(tampered), approval.signatureHex]),
      harness,
      "BadSignature",
    );
  });

  it("reverts BadSignature when signed by a different key than the registered one", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(3),
    });

    const otherKey = createTestPqKey(seedOf(4));
    const otherApproval = await signAndRegisterApproval({
      walletClient: wallet,
      chainId: CHAIN_ID,
      text: VALID_TEXT,
      keyPair: otherKey,
    });

    await viem.assertions.revertWithCustomError(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(VALID_TEXT), otherApproval.signatureHex]),
      harness,
      "BadSignature",
    );
  });

  it("reverts KeyNotRegistered when the signer has no registered key", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(5),
      registered: false,
    });

    const approval = await signer.sign(CHAIN_ID, VALID_TEXT);
    await viem.assertions.revertWithCustomError(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(VALID_TEXT), approval.signatureHex]),
      harness,
      "KeyNotRegistered",
    );
  });

  it("reverts PossessionNotProven when possessionProven is false", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(6),
      possessionProven: false,
    });

    const approval = await signer.sign(CHAIN_ID, VALID_TEXT);
    await viem.assertions.revertWithCustomError(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(VALID_TEXT), approval.signatureHex]),
      harness,
      "PossessionNotProven",
    );
  });

  it("reverts UnsupportedAlgorithm when algorithmId is not 1", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(7),
      algorithmId: 2,
    });

    const approval = await signer.sign(CHAIN_ID, VALID_TEXT);
    await viem.assertions.revertWithCustomErrorWithArgs(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(VALID_TEXT), approval.signatureHex]),
      harness,
      "UnsupportedAlgorithm",
      [2],
    );
  });

  it("reverts BadSignatureLength on 4,626-byte and 4,628-byte signatures", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const shortSig: Hex = toHex(new Uint8Array(4626));
    const longSig: Hex = toHex(new Uint8Array(4628));

    await viem.assertions.revertWithCustomErrorWithArgs(
      harness.read.verify([wallet.account.address, CHAIN_ID, stringToHex(VALID_TEXT), shortSig]),
      harness,
      "BadSignatureLength",
      [4626n],
    );
    await viem.assertions.revertWithCustomErrorWithArgs(
      harness.read.verify([wallet.account.address, CHAIN_ID, stringToHex(VALID_TEXT), longSig]),
      harness,
      "BadSignatureLength",
      [4628n],
    );
  });

  it("reverts ReservedPrefix when text starts with qorechain-", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const validLenSig: Hex = toHex(new Uint8Array(4627));

    await viem.assertions.revertWithCustomError(
      harness.read.verify([wallet.account.address, CHAIN_ID, stringToHex("qorechain-msg-v1|forged"), validLenSig]),
      harness,
      "ReservedPrefix",
    );
  });

  it("reverts PrecompileInactive(0x...0a02) when pqcKeyStatus has no code", async () => {
    const { viem } = await network.create();
    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const validLenSig: Hex = toHex(new Uint8Array(4627));

    await viem.assertions.revertWithCustomErrorWithArgs(
      harness.read.verify([wallet.account.address, CHAIN_ID, stringToHex(VALID_TEXT), validLenSig]),
      harness,
      "PrecompileInactive",
      [PQC_KEY_STATUS_ADDRESS],
    );
  });

  it("reverts PrecompileInactive(0x...0a01) when only pqcKeyStatus is installed", async () => {
    const { viem, provider } = await network.create();
    await installPqcMocks({ provider, artifacts, installVerify: false, installKeyStatus: true });

    const [wallet] = await viem.getWalletClients();
    const harness = await viem.deployContract("PQHarness");
    const signer = await createPreVerifiedSigner({
      walletClient: wallet,
      signer: wallet.account.address,
      seed: seedOf(8),
    });

    const approval = await signer.sign(CHAIN_ID, VALID_TEXT, { registerInMock: false });
    await viem.assertions.revertWithCustomErrorWithArgs(
      harness.read.verify([signer.signer, CHAIN_ID, stringToHex(VALID_TEXT), approval.signatureHex]),
      harness,
      "PrecompileInactive",
      [PQC_VERIFY_ADDRESS],
    );
  });
});
