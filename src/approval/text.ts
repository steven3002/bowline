/** Maximum UTF-8 byte length QoreX `signArbitrary` accepts. */
export const MAX_APPROVAL_TEXT_BYTES = 4096;

/** Reserved prefix that arbitrary signed texts must never begin with. */
export const RESERVED_SIGNING_PREFIX = "qorechain-";

/** Default QoreChain testnet EVM chain identifier used in approval texts. */
export const DEFAULT_APPROVAL_EVM_CHAIN_ID = "9800";

/** Explicitly typed field accepted by {@link approvalText}. */
export type TypedApprovalField =
  | { kind: "address"; value: string }
  | { kind: "uint256"; value: bigint | number | string }
  | { kind: "bytes32"; value: string }
  | { kind: "string"; value: string };

/** Field value accepted by {@link approvalText}. */
export type ApprovalField = string | number | bigint | TypedApprovalField;

/** Options for {@link approvalText}. */
export interface ApprovalTextOptions {
  /** EVM chain id placed in the third slot (default `"9800"`). */
  evmChainId?: string | number | bigint;
}

const textEncoder = new TextEncoder();
const HEX_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HEX_BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;
const DECIMAL_UINT_RE = /^\d+$/;

/**
 * Formats a single approval-text field to match Solidity's `PQText` output byte for byte.
 */
export function formatApprovalField(field: ApprovalField): string {
  if (typeof field === "bigint") {
    if (field < 0n) {
      throw new Error("Approval numeric field must be non-negative.");
    }
    return field.toString(10);
  }
  if (typeof field === "number") {
    if (!Number.isSafeInteger(field) || field < 0) {
      throw new Error("Approval numeric field must be a non-negative safe integer.");
    }
    return field.toString(10);
  }
  if (typeof field === "string") {
    if (HEX_ADDRESS_RE.test(field) || HEX_BYTES32_RE.test(field)) {
      return field.toLowerCase();
    }
    return field;
  }

  switch (field.kind) {
    case "address":
      if (!HEX_ADDRESS_RE.test(field.value)) {
        throw new Error(`Invalid address field: ${field.value}`);
      }
      return field.value.toLowerCase();
    case "bytes32":
      if (!HEX_BYTES32_RE.test(field.value)) {
        throw new Error(`Invalid bytes32 field: ${field.value}`);
      }
      return field.value.toLowerCase();
    case "uint256": {
      const str = typeof field.value === "string" ? field.value : formatApprovalField(field.value);
      if (!DECIMAL_UINT_RE.test(str)) {
        throw new Error(`Invalid uint256 field: ${str}`);
      }
      return BigInt(str).toString(10);
    }
    case "string":
      return field.value;
  }
}

/**
 * Validates that a text obeys QoreX and `PQApproval` limits: 1 to 4,096 UTF-8 bytes
 * and never starting with `"qorechain-"`.
 */
export function assertValidApprovalText(text: string): Uint8Array {
  const bytes = textEncoder.encode(text);
  if (bytes.length === 0) {
    throw new Error("Approval text must not be empty.");
  }
  if (bytes.length > MAX_APPROVAL_TEXT_BYTES) {
    throw new Error(`Approval text exceeds ${MAX_APPROVAL_TEXT_BYTES} UTF-8 bytes (got ${bytes.length}).`);
  }
  if (text.startsWith(RESERVED_SIGNING_PREFIX)) {
    throw new Error(`Approval text must not start with the reserved prefix "${RESERVED_SIGNING_PREFIX}".`);
  }
  return bytes;
}

/**
 * Builds a pipe-delimited approval text `[appVersion, action, chainId, ...fields]`
 * identical byte for byte to `PQText` on chain.
 */
export function approvalText(
  appVersion: string,
  action: string,
  fields: readonly ApprovalField[] = [],
  options?: ApprovalTextOptions,
): string {
  const chainId =
    options?.evmChainId !== undefined ? formatApprovalField(options.evmChainId) : DEFAULT_APPROVAL_EVM_CHAIN_ID;
  const parts = [appVersion, action, chainId, ...fields.map(formatApprovalField)];
  const text = parts.join("|");
  assertValidApprovalText(text);
  return text;
}
