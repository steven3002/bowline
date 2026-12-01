import {
  QoreSealError,
  SEED_LENGTH,
  fromHex,
  sealKeysFromSeed,
  sealSeedFromMnemonic,
  toHex,
  type SealKeyPair,
} from "@qorechain/qoreseal";
import { parseAddress } from "@qorechain/qoresign";

export const SEAL_KEY_FILE_KIND = "bowline-seal-key";
export const SEAL_KEY_FILE_VERSION = 1;
/** The largest key index QoreSeal derives from a mnemonic (2^31 - 1). */
export const MAX_SEAL_KEY_INDEX = 0x7fffffff;

/**
 * One account's encryption seed. It stays on the user's device: whoever holds it can open
 * everything sealed to the account's current key. It never holds a mnemonic.
 */
export interface SealKeyFile {
  kind: typeof SEAL_KEY_FILE_KIND;
  version: typeof SEAL_KEY_FILE_VERSION;
  /** The account's `qor1…` address. */
  address: string;
  chainId: string;
  /** The index given to `sealSeedFromMnemonic`; the same mnemonic and index make the file again. */
  index: number;
  /** The 32-byte seed, as 64 lowercase hex characters. */
  seed: string;
}

const FIELDS = ["kind", "version", "address", "chainId", "index", "seed"] as const;
const CHAIN_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const SEED_RE = /^[0-9a-f]{64}$/;

const invalid = (message: string) => new QoreSealError("INVALID_KEY", message);

function checkIndex(index: unknown): number {
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index > MAX_SEAL_KEY_INDEX) {
    throw invalid("The key file's index must be a whole number from 0 to 2147483647.");
  }
  return index;
}

function qorAddress(address: unknown): string {
  try {
    if (typeof address !== "string") throw new Error();
    return parseAddress(address).bech32;
  } catch {
    throw invalid("The key file's address is not a QoreChain address.");
  }
}

/** `<address>.sealkey.json`, the name a key file is saved under. */
export function sealKeyFileName(address: string): string {
  return `${qorAddress(address)}.sealkey.json`;
}

/** Builds a key file from a 32-byte seed. `address` may be given in `qor1` or `0x` form. */
export function sealKeyFileFromSeed(input: { address: string; chainId: string; index: number; seed: Uint8Array }): SealKeyFile {
  if (!(input.seed instanceof Uint8Array) || input.seed.length !== SEED_LENGTH) {
    throw invalid(`The seed must be ${SEED_LENGTH} bytes.`);
  }
  if (!CHAIN_ID_RE.test(input.chainId)) throw invalid("The key file's chain id is not valid.");
  return {
    kind: SEAL_KEY_FILE_KIND,
    version: SEAL_KEY_FILE_VERSION,
    address: qorAddress(input.address),
    chainId: input.chainId,
    index: checkIndex(input.index),
    seed: toHex(input.seed),
  };
}

/** Makes the key file again from the account's mnemonic (`sealSeedFromMnemonic({ mnemonic, index })`). */
export function sealKeyFileFromMnemonic(input: { mnemonic: string; address: string; chainId: string; index: number }): SealKeyFile {
  const index = checkIndex(input.index);
  return sealKeyFileFromSeed({ ...input, index, seed: sealSeedFromMnemonic({ mnemonic: input.mnemonic, index }) });
}

/** The JSON text written to disk. */
export function sealKeyFileText(file: SealKeyFile): string {
  const checked = parseSealKeyFile(file);
  return `${JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, checked[f]])), null, 2)}\n`;
}

/**
 * Reads and checks a key file (its JSON text or the parsed object). Refuses unknown fields, so a
 * file carrying anything else, such as a mnemonic, is never accepted. With `expect`, also checks
 * that it belongs to that account and chain.
 */
export function parseSealKeyFile(input: string | object, expect: { address?: string; chainId?: string } = {}): SealKeyFile {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      throw invalid("This is not a key file: it is not JSON.");
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid("This is not a key file.");
  const v = value as Record<string, unknown>;
  const extra = Object.keys(v).filter((k) => !(FIELDS as readonly string[]).includes(k));
  if (extra.length > 0) throw invalid(`A key file holds only ${FIELDS.join(", ")}; this one also has ${extra.join(", ")}.`);
  if (v.kind !== SEAL_KEY_FILE_KIND) throw invalid(`This is not a key file: its kind is not "${SEAL_KEY_FILE_KIND}".`);
  if (v.version !== SEAL_KEY_FILE_VERSION) throw invalid(`Key file version ${String(v.version)} is not supported.`);
  if (typeof v.chainId !== "string" || !CHAIN_ID_RE.test(v.chainId)) throw invalid("The key file's chain id is not valid.");
  if (typeof v.seed !== "string" || !SEED_RE.test(v.seed)) throw invalid("The key file's seed must be 64 lowercase hex characters.");
  const address = qorAddress(v.address);
  if (address !== v.address) throw invalid("The key file's address must be in qor1 form.");
  const file: SealKeyFile = {
    kind: SEAL_KEY_FILE_KIND,
    version: SEAL_KEY_FILE_VERSION,
    address,
    chainId: v.chainId,
    index: checkIndex(v.index),
    seed: v.seed,
  };
  if (expect.chainId !== undefined && file.chainId !== expect.chainId) {
    throw new QoreSealError("INVALID_ARGUMENT", `This key file is for chain ${file.chainId}, not ${expect.chainId}.`);
  }
  if (expect.address !== undefined && file.address !== qorAddress(expect.address)) {
    throw new QoreSealError("INVALID_ARGUMENT", `This key file belongs to ${file.address}, not ${expect.address}.`);
  }
  return file;
}

/** The ML-KEM-1024 and X25519 key pairs the key file's seed gives (`sealKeysFromSeed`). */
export function keysFromKeyFile(file: SealKeyFile | string): SealKeyPair {
  return sealKeysFromSeed(fromHex(parseSealKeyFile(file).seed));
}
