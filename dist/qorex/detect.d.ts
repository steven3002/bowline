/** Minimal `window.qorex.native` provider interface exposed by the QoreX extension and app. */
export interface QorexNativeProvider {
    capabilities?: readonly string[];
    enable(chainId: string): Promise<void>;
    getKey(chainId: string): Promise<{
        name?: string;
        algo?: string;
        bech32Address: string;
        pubKey?: Uint8Array;
    }>;
    signArbitrary?(chainId: string, signer: string, data: string): Promise<unknown>;
    verifyArbitrary?(chainId: string, signer: string, data: string, signature: unknown): Promise<boolean>;
    signAndBroadcast?(request: {
        chainId: string;
        messages: ReadonlyArray<{
            typeUrl: string;
            value: Uint8Array;
        }>;
        memo?: string;
        gasLimit?: number;
    }): Promise<{
        txHash: string;
        code: number;
        height?: number | string;
        shield?: string;
        rawLog?: string;
    }>;
}
/** Minimal window shape inspected by {@link detectQorex}. */
export interface QorexWindowLike {
    qorex?: {
        native?: QorexNativeProvider;
    };
}
/** Result of {@link detectQorex}. */
export interface QorexDetection {
    present: boolean;
    canSignText: boolean;
    canSendNative: boolean;
    capabilities: readonly string[];
}
/**
 * Inspects `window.qorex.native` and its `capabilities` list, with the documented fallback
 * for QoreX app 1.2.0 where methods exist without a declared `capabilities` list.
 */
export declare function detectQorex(targetWindow?: QorexWindowLike): QorexDetection;
//# sourceMappingURL=detect.d.ts.map