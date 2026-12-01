import { QoreSealError } from "@qorechain/qoreseal";
import { parseAddress } from "@qorechain/qoresign";
import { bytesToHex, bytesToString, encodeFunctionData, hexToBytes, keccak256, stringToBytes } from "viem";
/** The card functions and event every encrypted app's contract has. */
export const SEAL_CARDS_ABI = [
    {
        type: "function",
        name: "publishCard",
        stateMutability: "nonpayable",
        inputs: [{ name: "card", type: "bytes" }],
        outputs: [],
    },
    {
        type: "function",
        name: "cardHash",
        stateMutability: "view",
        inputs: [{ name: "account", type: "address" }],
        outputs: [{ name: "", type: "bytes32" }],
    },
    {
        type: "event",
        name: "CardPublished",
        anonymous: false,
        inputs: [
            { name: "account", type: "address", indexed: true },
            { name: "card", type: "bytes", indexed: false },
        ],
    },
];
/** The widest `eth_getLogs` range the public testnet EVM RPCs accept. */
export const DEFAULT_LOG_BLOCK_RANGE = 10000n;
const CARD_PUBLISHED = SEAL_CARDS_ABI[2];
const ZERO_HASH = `0x${"0".repeat(64)}`;
const cardError = (reason, message) => new QoreSealError("CARD_INVALID", message, { reason });
/** The bytes published on chain for a card: its JSON, UTF-8 encoded. */
export function cardBytes(card) {
    return stringToBytes(JSON.stringify(card));
}
/** `keccak256` of {@link cardBytes}, the value the contract stores in `cardHash`. */
export function cardHash(card) {
    return keccak256(card instanceof Uint8Array ? card : cardBytes(card));
}
/** Call data for `publishCard(cardBytes(card))`, for any wallet or client that sends it. */
export function publishCardData(card) {
    return encodeFunctionData({ abi: SEAL_CARDS_ABI, functionName: "publishCard", args: [bytesToHex(cardBytes(card))] });
}
/** Reads a card back from published bytes. Its signature is checked later, against the chain, when sealing. */
export function cardFromBytes(bytes) {
    let card;
    try {
        card = JSON.parse(bytesToString(bytes));
    }
    catch {
        throw cardError("not-a-card", "The published card is not JSON.");
    }
    const c = card;
    if (!c || typeof c !== "object" || c.version !== 1 || typeof c.address !== "string" || typeof c.chainId !== "string" || !c.signature) {
        throw cardError("not-a-card", "The published bytes are not a recipient card.");
    }
    return c;
}
/**
 * Finds the account's newest `CardPublished` card, searching back from `toBlock`, and checks it
 * against the hash the contract stores. Refuses with `CARD_INVALID` when there is no card, when the
 * newest card does not match the stored hash, or when it names another account.
 */
export async function findCard(input) {
    const account = parseAddress(input.account);
    const evm = account.hex;
    const stored = (await input.publicClient.readContract({
        address: input.contract,
        abi: SEAL_CARDS_ABI,
        functionName: "cardHash",
        args: [evm],
    })).toLowerCase();
    if (stored === ZERO_HASH)
        throw cardError("not-published", `${account.bech32} has not published a card.`);
    const range = input.blockRange ?? DEFAULT_LOG_BLOCK_RANGE;
    if (range <= 0n)
        throw new QoreSealError("INVALID_ARGUMENT", "blockRange must be above zero.");
    let to = input.toBlock ?? (await input.publicClient.getBlockNumber());
    while (to >= input.fromBlock) {
        const from = to - range + 1n > input.fromBlock ? to - range + 1n : input.fromBlock;
        const logs = await input.publicClient.getLogs({ address: input.contract, event: CARD_PUBLISHED, args: { account: evm }, fromBlock: from, toBlock: to });
        const newest = [...logs]
            .filter((l) => l.args.card !== undefined && l.args.account?.toLowerCase() === evm.toLowerCase())
            .sort((a, b) => (a.blockNumber === b.blockNumber ? (a.logIndex ?? 0) - (b.logIndex ?? 0) : (a.blockNumber ?? 0n) < (b.blockNumber ?? 0n) ? -1 : 1))
            .at(-1);
        if (newest) {
            const bytes = hexToBytes(newest.args.card);
            const hash = cardHash(bytes);
            if (hash !== stored)
                throw cardError("hash-mismatch", `The newest card of ${account.bech32} does not match the hash the contract stores.`);
            const card = cardFromBytes(bytes);
            if (card.address !== account.bech32)
                throw cardError("other-account", `The card published by ${account.bech32} is for ${card.address}.`);
            return { card, hash, blockNumber: newest.blockNumber ?? to };
        }
        to = from - 1n;
    }
    throw cardError("not-found", `No CardPublished event for ${account.bech32} was found from block ${input.fromBlock}.`);
}
//# sourceMappingURL=cards.js.map