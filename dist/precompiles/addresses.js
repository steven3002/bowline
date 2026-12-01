/** Address of QoreChain's `pqcVerify` precompile (lowercase per chain convention). */
export const PQC_VERIFY_ADDRESS = "0x0000000000000000000000000000000000000a01";
/** Address of QoreChain's `pqcKeyStatus` precompile (lowercase per chain convention). */
export const PQC_KEY_STATUS_ADDRESS = "0x0000000000000000000000000000000000000a02";
/** Expected byte length of an ML-DSA-87 public key. */
export const ML_DSA_87_PUBLIC_KEY_LENGTH = 2592;
/** Expected byte length of an ML-DSA-87 signature. */
export const ML_DSA_87_SIGNATURE_LENGTH = 4627;
/** QoreChain algorithm identifier for ML-DSA-87. */
export const ALGORITHM_ML_DSA_87 = 1;
/** ABI fragments for QoreChain's `IQorePQC` precompiles. */
export const IQORE_PQC_ABI = [
    {
        type: "function",
        name: "pqcVerify",
        stateMutability: "view",
        inputs: [
            { name: "pubkey", type: "bytes" },
            { name: "signature", type: "bytes" },
            { name: "message", type: "bytes" },
        ],
        outputs: [{ name: "valid", type: "bool" }],
    },
    {
        type: "function",
        name: "pqcKeyStatus",
        stateMutability: "view",
        inputs: [{ name: "account", type: "address" }],
        outputs: [
            { name: "registered", type: "bool" },
            { name: "algorithmId", type: "uint8" },
            { name: "pubkey", type: "bytes" },
            { name: "possessionProven", type: "bool" },
        ],
    },
];
//# sourceMappingURL=addresses.js.map