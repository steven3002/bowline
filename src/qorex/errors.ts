/** Error with a plain-English user message and optional QoreX/EIP-1193 or chain error code. */
export class QorexError extends Error {
  readonly code?: number;
  readonly reason?: string;

  constructor(message: string, options?: { code?: number; reason?: string; cause?: unknown }) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "QorexError";
    this.code = options?.code;
    this.reason = options?.reason;
  }
}

interface RawQorexError {
  code?: unknown;
  reason?: unknown;
  message?: unknown;
  shortMessage?: unknown;
  cause?: unknown;
}

function extractFields(error: unknown): { code?: number; reason?: string; rawMessage: string } {
  if (!error || typeof error !== "object") {
    return { rawMessage: String(error ?? "") };
  }
  const obj = error as RawQorexError;
  const cause = obj.cause && typeof obj.cause === "object" ? (obj.cause as RawQorexError) : undefined;
  const code =
    typeof obj.code === "number"
      ? obj.code
      : typeof cause?.code === "number"
        ? cause.code
        : undefined;
  const reason =
    typeof obj.reason === "string"
      ? obj.reason
      : typeof cause?.reason === "string"
        ? cause.reason
        : undefined;
  const rawMessage = [obj.shortMessage, obj.message, cause?.message]
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .join(" ");
  return { code, reason, rawMessage };
}

/**
 * Maps a QoreX wallet error to a plain-English {@link QorexError}.
 */
export function mapQorexError(error: unknown): QorexError {
  if (error instanceof QorexError) {
    return error;
  }

  const { code, reason, rawMessage } = extractFields(error);
  const lower = rawMessage.toLowerCase();

  if (code === 4001) {
    return new QorexError("You declined the signature in QoreX.", { code, reason, cause: error });
  }

  if (reason === "pqc-key-missing" || lower.includes("pqc-key-missing")) {
    return new QorexError("Send one transaction from QoreX first to register your post-quantum key.", {
      code: code ?? 4100,
      reason: "pqc-key-missing",
      cause: error,
    });
  }

  if (lower.includes("coin 118") || lower.includes("cannot send on qorechain's evm lane")) {
    return new QorexError(
      "This account uses a QoreChain (coin 118) key and cannot send on the EVM lane. Import a MetaMask (coin 60) account in QoreX.",
      { code: code ?? 4100, reason: reason ?? "coin-118-evm-unsupported", cause: error },
    );
  }

  if (code === 4100) {
    if (lower.includes("switch the network") || lower.includes("does not match")) {
      return new QorexError("Switch to the required network inside QoreX and try again.", {
        code,
        reason,
        cause: error,
      });
    }
    return new QorexError("QoreX could not authorise this request. Unlock QoreX and check your selected account and network.", {
      code,
      reason,
      cause: error,
    });
  }

  if (code === 4200) {
    if (reason === "amino-unsupported" || lower.includes("amino")) {
      return new QorexError("QoreX does not support Amino signing. Use direct signing instead.", {
        code,
        reason: "amino-unsupported",
        cause: error,
      });
    }
    if (lower.includes("native lane")) {
      return new QorexError("This operation is not supported on the EVM lane. Use the QoreChain native lane instead.", {
        code,
        reason,
        cause: error,
      });
    }
    return new QorexError("This operation is not supported by QoreX.", { code, reason, cause: error });
  }

  if (code === 4902) {
    return new QorexError("QoreX does not sign for this network.", { code, reason, cause: error });
  }

  return new QorexError(rawMessage || "QoreX request failed.", { code, reason, cause: error });
}

/**
 * Formats a non-zero native transaction broadcast code into a plain-English {@link QorexError}.
 */
export function formatNativeBroadcastError(code: number, rawLog?: string): QorexError {
  const detail = rawLog && rawLog.trim().length > 0 ? `: ${rawLog.trim()}` : "";
  return new QorexError(`The QoreChain network rejected the transaction (code ${code})${detail}`, { code });
}
