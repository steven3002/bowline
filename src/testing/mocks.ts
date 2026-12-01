import { toHex, type Address, type Hex } from "viem";

/** Address of QoreChain's `pqcVerify` precompile (lowercase per chain convention). */
export const PQC_VERIFY_ADDRESS: Address = "0x0000000000000000000000000000000000000a01";

/** Address of QoreChain's `pqcKeyStatus` precompile (lowercase per chain convention). */
export const PQC_KEY_STATUS_ADDRESS: Address = "0x0000000000000000000000000000000000000a02";

/** Minimal EIP-1193 provider interface accepting `hardhat_setCode`. */
export interface HardhatCodeProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

/** Minimal Hardhat artifact reader used to load compiled mock runtime bytecode. */
export interface ArtifactReader {
  readArtifact(name: string): Promise<{ deployedBytecode: string }>;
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
] as const;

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
] as const;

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
export async function installPqcMocks(options: InstallPqcMocksOptions): Promise<void> {
  const {
    provider,
    artifacts,
    installVerify = true,
    installKeyStatus = true,
    verifyArtifactName = "MockPQCVerify",
    keyStatusArtifactName = "MockPQCKeyStatus",
  } = options;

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
export async function setMockKeyStatus(args: SetMockKeyStatusArgs): Promise<Hex> {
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
export async function registerMockVerifiedDigest(walletClient: MockWriteClient, digest: Hex): Promise<Hex> {
  return walletClient.writeContract({
    address: PQC_VERIFY_ADDRESS,
    abi: MOCK_VERIFY_ABI,
    functionName: "registerVerified",
    args: [digest],
  });
}

async function readDeployedBytecode(artifacts: ArtifactReader | undefined, name: string): Promise<Hex> {
  if (!artifacts) {
    throw new Error(`installPqcMocks requires either artifacts or explicit bytecode for ${name}`);
  }
  const artifact = await artifacts.readArtifact(name);
  if (!artifact.deployedBytecode || artifact.deployedBytecode === "0x") {
    throw new Error(`Artifact ${name} has empty deployedBytecode`);
  }
  return artifact.deployedBytecode as Hex;
}
