import { mldsa87, type KeyPair } from "@qorechain/pqc";
import { messagePqSignBytes } from "@qorechain/qoresign";
import { encodeAbiParameters, keccak256, toHex, type Address, type Hex } from "viem";
import {
  registerMockVerifiedDigest,
  setMockKeyStatus,
  type MockWriteClient,
} from "./mocks.js";

export {
  MOCK_KEY_STATUS_ABI,
  MOCK_VERIFY_ABI,
  PQC_KEY_STATUS_ADDRESS,
  PQC_VERIFY_ADDRESS,
  installPqcMocks,
  registerMockVerifiedDigest,
  setMockKeyStatus,
  type ArtifactReader,
  type HardhatCodeProvider,
  type InstallPqcMocksOptions,
  type MockWriteClient,
  type SetMockKeyStatusArgs,
} from "./mocks.js";

/** Result of signing and pre-verifying an approval text in tests. */
export interface PreVerifiedApproval {
  chainId: string;
  text: string;
  signedBytes: Uint8Array;
  signedHex: Hex;
  signature: Uint8Array;
  signatureHex: Hex;
  pubkey: Uint8Array;
  pubkeyHex: Hex;
  keyHash: Hex;
  digest: Hex;
}

/** Options for {@link signAndRegisterApproval}. */
export interface SignAndRegisterArgs {
  walletClient: MockWriteClient;
  chainId: string;
  text: string | Uint8Array;
  keyPair: KeyPair;
  /** Whether to register the verified digest in `MockPQCVerify` (default `true`). */
  registerInMock?: boolean;
}

/** Options for {@link createPreVerifiedSigner}. */
export interface CreatePreVerifiedSignerArgs {
  walletClient: MockWriteClient;
  signer: Address;
  /** Optional 32-byte deterministic seed for the throwaway test key. */
  seed?: Uint8Array;
  registered?: boolean;
  algorithmId?: number;
  possessionProven?: boolean;
}

/** Bound test signer holding a throwaway ML-DSA-87 key pair registered in `MockPQCKeyStatus`. */
export interface PreVerifiedSigner {
  signer: Address;
  keyPair: KeyPair;
  pubkeyHex: Hex;
  keyHash: Hex;
  /** Updates this signer's status fields in `MockPQCKeyStatus` for negative tests. */
  setStatus(overrides: {
    registered?: boolean;
    algorithmId?: number;
    pubkey?: Hex | Uint8Array;
    possessionProven?: boolean;
  }): Promise<Hex>;
  /** Signs `text` with ML-DSA-87, verifies it off-chain, and registers its digest in `MockPQCVerify`. */
  sign(chainId: string, text: string | Uint8Array, options?: { registerInMock?: boolean }): Promise<PreVerifiedApproval>;
}

/**
 * Computes the digest `keccak256(abi.encode(pubkey, signature, message))` checked by `MockPQCVerify`.
 */
export function computeMockVerifyDigest(pubkey: Hex, signature: Hex, message: Hex): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes" }, { type: "bytes" }, { type: "bytes" }],
      [pubkey, signature, message],
    ),
  );
}

/**
 * Generates a throwaway ML-DSA-87 test key pair.
 */
export function createTestPqKey(seed?: Uint8Array): KeyPair {
  return mldsa87.keygen(seed);
}

/**
 * Signs `messagePqSignBytes(chainId, text)` with ML-DSA-87, verifies the signature in TypeScript,
 * and registers the input digest in `MockPQCVerify`.
 */
export async function signAndRegisterApproval(args: SignAndRegisterArgs): Promise<PreVerifiedApproval> {
  const signedBytes = messagePqSignBytes(args.chainId, args.text);
  const signature = mldsa87.sign(args.keyPair.secretKey, signedBytes);

  if (!mldsa87.verify(args.keyPair.publicKey, signedBytes, signature)) {
    throw new Error("ML-DSA-87 self-verification failed");
  }

  const pubkeyHex = toHex(args.keyPair.publicKey);
  const signatureHex = toHex(signature);
  const signedHex = toHex(signedBytes);
  const digest = computeMockVerifyDigest(pubkeyHex, signatureHex, signedHex);

  if (args.registerInMock ?? true) {
    await registerMockVerifiedDigest(args.walletClient, digest);
  }

  return {
    chainId: args.chainId,
    text: typeof args.text === "string" ? args.text : new TextDecoder().decode(args.text),
    signedBytes,
    signedHex,
    signature,
    signatureHex,
    pubkey: args.keyPair.publicKey,
    pubkeyHex,
    keyHash: keccak256(pubkeyHex),
    digest,
  };
}

/**
 * Creates a throwaway ML-DSA-87 key pair, sets its status in `MockPQCKeyStatus`,
 * and returns a helper to sign and register approvals in one call.
 */
export async function createPreVerifiedSigner(args: CreatePreVerifiedSignerArgs): Promise<PreVerifiedSigner> {
  const keyPair = createTestPqKey(args.seed);
  const pubkeyHex = toHex(keyPair.publicKey);
  const keyHash = keccak256(pubkeyHex);

  let current = {
    registered: args.registered ?? true,
    algorithmId: args.algorithmId ?? 1,
    pubkey: pubkeyHex as Hex | Uint8Array,
    possessionProven: args.possessionProven ?? true,
  };

  await setMockKeyStatus({
    walletClient: args.walletClient,
    account: args.signer,
    ...current,
  });

  return {
    signer: args.signer,
    keyPair,
    pubkeyHex,
    keyHash,
    async setStatus(overrides) {
      current = { ...current, ...overrides };
      return setMockKeyStatus({
        walletClient: args.walletClient,
        account: args.signer,
        ...current,
      });
    },
    async sign(chainId, text, options) {
      return signAndRegisterApproval({
        walletClient: args.walletClient,
        chainId,
        text,
        keyPair,
        registerInMock: options?.registerInMock ?? true,
      });
    },
  };
}
