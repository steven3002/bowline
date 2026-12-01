import { parseAddress } from "@qorechain/qoresign";
/**
 * Converts a `0x...` or `qor1...` QoreChain address to its `qor1...` bech32 form for the same 20 bytes.
 */
export function nativeAddress(address) {
    return parseAddress(address).bech32;
}
/**
 * Converts a `qor1...` or `0x...` QoreChain address to its EIP-55 checksummed `0x...` form for the same 20 bytes.
 */
export function evmAddress(address) {
    return parseAddress(address).hex;
}
//# sourceMappingURL=convert.js.map