import type { Address } from "viem";
/**
 * Converts a `0x...` or `qor1...` QoreChain address to its `qor1...` bech32 form for the same 20 bytes.
 */
export declare function nativeAddress(address: string): string;
/**
 * Converts a `qor1...` or `0x...` QoreChain address to its EIP-55 checksummed `0x...` form for the same 20 bytes.
 */
export declare function evmAddress(address: string): Address;
//# sourceMappingURL=convert.d.ts.map