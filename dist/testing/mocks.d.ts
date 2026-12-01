import { type Address, type Hex } from "viem";
/** Address of QoreChain's `pqcVerify` precompile (lowercase per chain convention). */
export declare const PQC_VERIFY_ADDRESS: Address;
/** Address of QoreChain's `pqcKeyStatus` precompile (lowercase per chain convention). */
export declare const PQC_KEY_STATUS_ADDRESS: Address;
/** Minimal EIP-1193 provider interface accepting `hardhat_setCode`. */
export interface HardhatCodeProvider {
    request(args: {
        method: string;
        params?: unknown[];
    }): Promise<unknown>;
}
/** Minimal Hardhat artifact reader used to load compiled mock runtime bytecode. */
export interface ArtifactReader {
    readArtifact(name: string): Promise<{
        deployedBytecode: string;
    }>;
}
/** Minimal viem wallet client surface required to configure mock state. */
export interface MockWriteClient {
    writeContract(args: {
        address: Address;
        abi: readonly unknown[];
        functionName: string;
        args?: readonly unknown[];
    }): Promise<Hex>;
}
/** Options for {@link installPqcMocks}. */
export interface InstallPqcMocksOptions {
    /** Hardhat provider supporting `hardhat_setCode`. */
    provider: HardhatCodeProvider;
    /** Hardhat `artifacts` helper to load `MockPQCVerify` and `MockPQCKeyStatus`. */
    artifacts?: ArtifactReader;
    /** Optional pre-loaded runtime bytecode for `MockPQCVerify`. */
    verifyBytecode?: Hex;
    /** Optional pre-loaded runtime bytecode for `MockPQCKeyStatus`. */
    keyStatusBytecode?: Hex;
    /** Whether to install `MockPQCVerify` at `0x...0a01` (default `true`). */
    installVerify?: boolean;
    /** Whether to install `MockPQCKeyStatus` at `0x...0a02` (default `true`). */
    installKeyStatus?: boolean;
    /** Artifact name for `MockPQCVerify` (default `"MockPQCVerify"`). */
    verifyArtifactName?: string;
    /** Artifact name for `MockPQCKeyStatus` (default `"MockPQCKeyStatus"`). */
    keyStatusArtifactName?: string;
}
/** ABI fragment for `MockPQCKeyStatus.setKeyStatus`. */
export declare const MOCK_KEY_STATUS_ABI: readonly [{
    readonly type: "function";
    readonly name: "setKeyStatus";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly name: "account";
        readonly type: "address";
    }, {
        readonly name: "registered";
        readonly type: "bool";
    }, {
        readonly name: "algorithmId";
        readonly type: "uint8";
    }, {
        readonly name: "pubkey";
        readonly type: "bytes";
    }, {
        readonly name: "possessionProven";
        readonly type: "bool";
    }];
    readonly outputs: readonly [];
}];
/** ABI fragment for `MockPQCVerify.registerVerified` and `revokeVerified`. */
export declare const MOCK_VERIFY_ABI: readonly [{
    readonly type: "function";
    readonly name: "registerVerified";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly name: "digest";
        readonly type: "bytes32";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "revokeVerified";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly name: "digest";
        readonly type: "bytes32";
    }];
    readonly outputs: readonly [];
}];
/** Arguments for {@link setMockKeyStatus}. */
export interface SetMockKeyStatusArgs {
    walletClient: MockWriteClient;
    account: Address;
    registered: boolean;
    algorithmId: number;
    pubkey: Hex | Uint8Array;
    possessionProven: boolean;
}
/**
 * Installs `MockPQCVerify` at `0x...0a01` and `MockPQCKeyStatus` at `0x...0a02` using `hardhat_setCode`.
 */
export declare function installPqcMocks(options: InstallPqcMocksOptions): Promise<void>;
/**
 * Configures an account's key status in the installed `MockPQCKeyStatus` double.
 */
export declare function setMockKeyStatus(args: SetMockKeyStatusArgs): Promise<Hex>;
/**
 * Registers an off-chain verified `(pubkey, signature, message)` digest in `MockPQCVerify`.
 */
export declare function registerMockVerifiedDigest(walletClient: MockWriteClient, digest: Hex): Promise<Hex>;
//# sourceMappingURL=mocks.d.ts.map