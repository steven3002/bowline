export type AgentErrorKind =
  | "limit"
  | "expired"
  | "disabled"
  | "not-allowed"
  | "stale-nonce"
  | "relayer-signature"
  | "invalid-input"
  | "chain";

/** A plain-English error from the agent module, with the chain code behind it when there is one. */
export class AgentError extends Error {
  readonly kind: AgentErrorKind;
  readonly code?: number;
  readonly codespace?: string;
  /** For a daily-limit refusal: what the rule still allows today, in uqor. */
  readonly leftTodayUqor?: bigint;

  constructor(
    message: string,
    options: { kind: AgentErrorKind; code?: number; codespace?: string; leftTodayUqor?: bigint; cause?: unknown },
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AgentError";
    this.kind = options.kind;
    this.code = options.code;
    this.codespace = options.codespace;
    this.leftTodayUqor = options.leftTodayUqor;
  }
}

interface KnownCode {
  codespace: "abstractaccount" | "pqc";
  code: number;
  kind: AgentErrorKind;
  chainText: string;
}

// The texts the chain registers for these codes; a refusal's reason ends with one of them.
const KNOWN: readonly KnownCode[] = [
  { codespace: "abstractaccount", code: 5, kind: "limit", chainText: "spending limit exceeded" },
  { codespace: "abstractaccount", code: 6, kind: "expired", chainText: "session key expired" },
  { codespace: "abstractaccount", code: 9, kind: "disabled", chainText: "abstract account module is disabled" },
  { codespace: "abstractaccount", code: 10, kind: "not-allowed", chainText: "authenticator not permitted for this action" },
  { codespace: "abstractaccount", code: 11, kind: "stale-nonce", chainText: "authenticator signature replay binding mismatch" },
  { codespace: "pqc", code: 21, kind: "relayer-signature", chainText: "hybrid PQC signature verification failed" },
];

/** Formats uqor as QOR (1 QOR = 1,000,000 uqor). */
export function formatQor(uqor: bigint): string {
  const whole = uqor / 1_000_000n;
  const frac = (uqor % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac} QOR` : `${whole} QOR`;
}

function leftToday(reason: string): bigint | undefined {
  const m = /daily limit \d+\w* exceeded: spent \d+, remaining (\d+)/.exec(reason);
  return m ? BigInt(m[1]) : undefined;
}

function plainMessage(known: KnownCode, left: bigint | undefined): string {
  switch (known.kind) {
    case "limit":
      return left === undefined
        ? "The payment is over the agent's spending limit."
        : `The payment is over the agent's daily limit: ${formatQor(left)} left today (the day resets at 00:00 UTC).`;
    case "expired":
      return "The agent's link has expired. The owner must link the agent key again.";
    case "disabled":
      return "Agents are switched off on this network.";
    case "not-allowed":
      return "The agent is not allowed to make this call.";
    case "stale-nonce":
      return "The agent's request used a stale nonce. Read the nonce again and retry once.";
    default:
      return "The relayer's own signature was refused.";
  }
}

function findKnown(codespace: string | undefined, code: number | undefined, text: string): KnownCode | undefined {
  const byCode = KNOWN.find((k) => k.code === code && k.codespace === codespace);
  return byCode ?? KNOWN.find((k) => text.includes(k.chainText));
}

/**
 * Turns a chain refusal into an {@link AgentError}: by `codespace` and `code` when the chain gave them,
 * otherwise by the registered text at the end of the reason (code-0 refusals carry only a reason).
 */
export function agentErrorFrom(input: { code?: number; codespace?: string; reason?: string; cause?: unknown }): AgentError {
  const text = input.reason ?? "";
  const known = findKnown(input.codespace, input.code, text);
  if (!known) {
    const label = input.code ? ` (code ${input.code}${input.codespace ? `, ${input.codespace}` : ""})` : "";
    return new AgentError(`The chain refused the agent's transaction${label}: ${text || "no reason given"}`, {
      kind: "chain",
      code: input.code,
      codespace: input.codespace,
      cause: input.cause,
    });
  }
  const left = known.kind === "limit" ? leftToday(text) : undefined;
  return new AgentError(plainMessage(known, left), {
    kind: known.kind,
    code: known.code,
    codespace: known.codespace,
    leftTodayUqor: left,
    cause: input.cause,
  });
}

/** Maps anything a signer or the SDK throws to an {@link AgentError}. */
export function toAgentError(err: unknown): AgentError {
  if (err instanceof AgentError) return err;
  const e = (err ?? {}) as { code?: unknown; codespace?: unknown; rawLog?: unknown; message?: unknown };
  const reason = [e.rawLog, e.message].filter((v): v is string => typeof v === "string").join(" ");
  return agentErrorFrom({
    code: typeof e.code === "number" ? e.code : undefined,
    codespace: typeof e.codespace === "string" ? e.codespace : undefined,
    reason: reason || String(err),
    cause: err,
  });
}
