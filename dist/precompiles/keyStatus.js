import { IQORE_PQC_ABI, PQC_KEY_STATUS_ADDRESS } from "./addresses.js";
/** Thrown when a PQC precompile returns empty data (`0x`), indicating it is inactive on this network. */
export class PrecompileInactiveError extends Error {
    precompile;
    constructor(precompile = PQC_KEY_STATUS_ADDRESS) {
        super(`PQC precompile at ${precompile} is inactive (returned empty data).`);
        this.name = "PrecompileInactiveError";
        this.precompile = precompile;
    }
}
function isZeroDataError(error) {
    let current = error;
    for (let depth = 0; depth < 6 && current && typeof current === "object"; depth++) {
        const rec = current;
        if (rec.name === "ContractFunctionZeroDataError") {
            return true;
        }
        const text = `${rec.shortMessage ?? ""} ${rec.message ?? ""}`;
        if (text.includes('returned no data ("0x")')) {
            return true;
        }
        current = rec.cause;
    }
    return false;
}
/**
 * Reads an account's post-quantum key status from `0x...0a02` without any state override.
 * Throws {@link PrecompileInactiveError} if the precompile returns empty data.
 */
export async function keyStatus(publicClient, address) {
    try {
        const [registered, algorithmId, pubkey, possessionProven] = await publicClient.readContract({
            address: PQC_KEY_STATUS_ADDRESS,
            abi: IQORE_PQC_ABI,
            functionName: "pqcKeyStatus",
            args: [address],
        });
        return { registered, algorithmId, pubkey, possessionProven };
    }
    catch (error) {
        if (isZeroDataError(error)) {
            throw new PrecompileInactiveError(PQC_KEY_STATUS_ADDRESS);
        }
        throw error;
    }
}
//# sourceMappingURL=keyStatus.js.map