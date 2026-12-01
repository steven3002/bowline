import { type KeyPair } from "@qorechain/pqc";
import { type Address, type Hex } from "viem";
import { type MockWriteClient } from "./mocks.js";
export { MOCK_KEY_STATUS_ABI, MOCK_VERIFY_ABI, PQC_KEY_STATUS_ADDRESS, PQC_VERIFY_ADDRESS, installPqcMocks, registerMockVerifiedDigest, setMockKeyStatus, type ArtifactReader, type HardhatCodeProvider, type InstallPqcMocksOptions, type MockWriteClient, type SetMockKeyStatusArgs, } from "./mocks.js";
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
    sign(chainId: string, text: string | Uint8Array, options?: {
        registerInMock?: boolean;
    }): Promise<PreVerifiedApproval>;
}
/**
 * Computes the digest `keccak256(abi.encode(pubkey, signature, message))` checked by `MockPQCVerify`.
 */
export declare function computeMockVerifyDigest(pubkey: Hex, signature: Hex, message: Hex): Hex;
/**
 * Generates a throwaway ML-DSA-87 test key pair.
 */
export declare function createTestPqKey(seed?: Uint8Array): KeyPair;
/**
 * Signs `messagePqSignBytes(chainId, text)` with ML-DSA-87, verifies the signature in TypeScript,
 * and registers the input digest in `MockPQCVerify`.
 */
export declare function signAndRegisterApproval(args: SignAndRegisterArgs): Promise<PreVerifiedApproval>;
/**
 * Creates a throwaway ML-DSA-87 key pair, sets its status in `MockPQCKeyStatus`,
 * and returns a helper to sign and register approvals in one call.
 */
export declare function createPreVerifiedSigner(args: CreatePreVerifiedSignerArgs): Promise<PreVerifiedSigner>;
//# sourceMappingURL=preVerified.d.ts.map