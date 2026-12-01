import type { Address } from "viem";
/** Address of QoreChain's `pqcVerify` precompile (lowercase per chain convention). */
export declare const PQC_VERIFY_ADDRESS: Address;
/** Address of QoreChain's `pqcKeyStatus` precompile (lowercase per chain convention). */
export declare const PQC_KEY_STATUS_ADDRESS: Address;
/** Expected byte length of an ML-DSA-87 public key. */
export declare const ML_DSA_87_PUBLIC_KEY_LENGTH = 2592;
/** Expected byte length of an ML-DSA-87 signature. */
export declare const ML_DSA_87_SIGNATURE_LENGTH = 4627;
/** QoreChain algorithm identifier for ML-DSA-87. */
export declare const ALGORITHM_ML_DSA_87 = 1;
/** ABI fragments for QoreChain's `IQorePQC` precompiles. */
export declare const IQORE_PQC_ABI: readonly [{
    readonly type: "function";
    readonly name: "pqcVerify";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly name: "pubkey";
        readonly type: "bytes";
    }, {
        readonly name: "signature";
        readonly type: "bytes";
    }, {
        readonly name: "message";
        readonly type: "bytes";
    }];
    readonly outputs: readonly [{
        readonly name: "valid";
        readonly type: "bool";
    }];
}, {
    readonly type: "function";
    readonly name: "pqcKeyStatus";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly name: "account";
        readonly type: "address";
    }];
    readonly outputs: readonly [{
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
}];
//# sourceMappingURL=addresses.d.ts.map