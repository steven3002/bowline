import { mldsa87 } from "@qorechain/pqc";
import { messagePqSignBytes } from "@qorechain/qoresign";
import { encodeAbiParameters, keccak256, toHex } from "viem";
import { registerMockVerifiedDigest, setMockKeyStatus, } from "./mocks.js";
export { MOCK_KEY_STATUS_ABI, MOCK_VERIFY_ABI, PQC_KEY_STATUS_ADDRESS, PQC_VERIFY_ADDRESS, installPqcMocks, registerMockVerifiedDigest, setMockKeyStatus, } from "./mocks.js";
/**
 * Computes the digest `keccak256(abi.encode(pubkey, signature, message))` checked by `MockPQCVerify`.
 */
export function computeMockVerifyDigest(pubkey, signature, message) {
    return keccak256(encodeAbiParameters([{ type: "bytes" }, { type: "bytes" }, { type: "bytes" }], [pubkey, signature, message]));
}
/**
 * Generates a throwaway ML-DSA-87 test key pair.
 */
export function createTestPqKey(seed) {
    return mldsa87.keygen(seed);
}
/**
 * Signs `messagePqSignBytes(chainId, text)` with ML-DSA-87, verifies the signature in TypeScript,
 * and registers the input digest in `MockPQCVerify`.
 */
export async function signAndRegisterApproval(args) {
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
export async function createPreVerifiedSigner(args) {
    const keyPair = createTestPqKey(args.seed);
    const pubkeyHex = toHex(keyPair.publicKey);
    const keyHash = keccak256(pubkeyHex);
    let current = {
        registered: args.registered ?? true,
        algorithmId: args.algorithmId ?? 1,
        pubkey: pubkeyHex,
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
//# sourceMappingURL=preVerified.js.map