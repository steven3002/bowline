/** Error with a plain-English user message and optional QoreX/EIP-1193 or chain error code. */
export declare class QorexError extends Error {
    readonly code?: number;
    readonly reason?: string;
    constructor(message: string, options?: {
        code?: number;
        reason?: string;
        cause?: unknown;
    });
}
/**
 * Maps a QoreX wallet error to a plain-English {@link QorexError}.
 */
export declare function mapQorexError(error: unknown): QorexError;
/**
 * Formats a non-zero native transaction broadcast code into a plain-English {@link QorexError}.
 */
export declare function formatNativeBroadcastError(code: number, rawLog?: string): QorexError;
//# sourceMappingURL=errors.d.ts.map