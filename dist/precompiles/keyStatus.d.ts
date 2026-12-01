import type { Address, Hex } from "viem";
import { IQORE_PQC_ABI } from "./addresses.js";
/** Decoded response from QoreChain's `pqcKeyStatus` precompile (`0x...0a02`). */
export interface PqcKeyStatus {
    registered: boolean;
    algorithmId: number;
    pubkey: Hex;
    possessionProven: boolean;
}
/** Minimal viem public client surface required by {@link keyStatus}. */
export interface KeyStatusReader {
    readContract(args: {
        address: Address;
        abi: typeof IQORE_PQC_ABI;
        functionName: "pqcKeyStatus";
        args: readonly [Address];
    }): Promise<readonly [boolean, number, Hex, boolean]>;
}
/** Thrown when a PQC precompile returns empty data (`0x`), indicating it is inactive on this network. */
export declare class PrecompileInactiveError extends Error {
    readonly precompile: Address;
    constructor(precompile?: Address);
}
/**
 * Reads an account's post-quantum key status from `0x...0a02` without any state override.
 * Throws {@link PrecompileInactiveError} if the precompile returns empty data.
 */
export declare function keyStatus(publicClient: KeyStatusReader, address: Address): Promise<PqcKeyStatus>;
//# sourceMappingURL=keyStatus.d.ts.map