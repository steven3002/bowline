import { toHex } from "viem";
/** Address of QoreChain's `pqcVerify` precompile (lowercase per chain convention). */
export const PQC_VERIFY_ADDRESS = "0x0000000000000000000000000000000000000a01";
/** Address of QoreChain's `pqcKeyStatus` precompile (lowercase per chain convention). */
export const PQC_KEY_STATUS_ADDRESS = "0x0000000000000000000000000000000000000a02";
/** ABI fragment for `MockPQCKeyStatus.setKeyStatus`. */
export const MOCK_KEY_STATUS_ABI = [
    {
        type: "function",
        name: "setKeyStatus",
        stateMutability: "nonpayable",
        inputs: [
            { name: "account", type: "address" },
            { name: "registered", type: "bool" },
            { name: "algorithmId", type: "uint8" },
            { name: "pubkey", type: "bytes" },
            { name: "possessionProven", type: "bool" },
        ],
        outputs: [],
    },
];
/** ABI fragment for `MockPQCVerify.registerVerified` and `revokeVerified`. */
export const MOCK_VERIFY_ABI = [
    {
        type: "function",
        name: "registerVerified",
        stateMutability: "nonpayable",
        inputs: [{ name: "digest", type: "bytes32" }],
        outputs: [],
    },
    {
        type: "function",
        name: "revokeVerified",
        stateMutability: "nonpayable",
        inputs: [{ name: "digest", type: "bytes32" }],
        outputs: [],
    },
];
/**
 * Installs `MockPQCVerify` at `0x...0a01` and `MockPQCKeyStatus` at `0x...0a02` using `hardhat_setCode`.
 */
export async function installPqcMocks(options) {
    const { provider, artifacts, installVerify = true, installKeyStatus = true, verifyArtifactName = "MockPQCVerify", keyStatusArtifactName = "MockPQCKeyStatus", } = options;
    if (installVerify) {
        const bytecode = options.verifyBytecode ?? (await readDeployedBytecode(artifacts, verifyArtifactName));
        await provider.request({
            method: "hardhat_setCode",
            params: [PQC_VERIFY_ADDRESS, bytecode],
        });
    }
    if (installKeyStatus) {
        const bytecode = options.keyStatusBytecode ?? (await readDeployedBytecode(artifacts, keyStatusArtifactName));
        await provider.request({
            method: "hardhat_setCode",
            params: [PQC_KEY_STATUS_ADDRESS, bytecode],
        });
    }
}
/**
 * Configures an account's key status in the installed `MockPQCKeyStatus` double.
 */
export async function setMockKeyStatus(args) {
    const pubkeyHex = typeof args.pubkey === "string" ? args.pubkey : toHex(args.pubkey);
    return args.walletClient.writeContract({
        address: PQC_KEY_STATUS_ADDRESS,
        abi: MOCK_KEY_STATUS_ABI,
        functionName: "setKeyStatus",
        args: [args.account, args.registered, args.algorithmId, pubkeyHex, args.possessionProven],
    });
}
/**
 * Registers an off-chain verified `(pubkey, signature, message)` digest in `MockPQCVerify`.
 */
export async function registerMockVerifiedDigest(walletClient, digest) {
    return walletClient.writeContract({
        address: PQC_VERIFY_ADDRESS,
        abi: MOCK_VERIFY_ABI,
        functionName: "registerVerified",
        args: [digest],
    });
}
async function readDeployedBytecode(artifacts, name) {
    if (!artifacts) {
        throw new Error(`installPqcMocks requires either artifacts or explicit bytecode for ${name}`);
    }
    const artifact = await artifacts.readArtifact(name);
    if (!artifact.deployedBytecode || artifact.deployedBytecode === "0x") {
        throw new Error(`Artifact ${name} has empty deployedBytecode`);
    }
    return artifact.deployedBytecode;
}
//# sourceMappingURL=mocks.js.map