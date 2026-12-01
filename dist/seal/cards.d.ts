import { type RecipientCard } from "@qorechain/qoreseal";
import { type Address, type Hex } from "viem";
/** The card functions and event every encrypted app's contract has. */
export declare const SEAL_CARDS_ABI: readonly [{
    readonly type: "function";
    readonly name: "publishCard";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly name: "card";
        readonly type: "bytes";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "cardHash";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly name: "account";
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly name: "";
        readonly type: "bytes32";
    }];
}, {
    readonly type: "event";
    readonly name: "CardPublished";
    readonly anonymous: false;
    readonly inputs: readonly [{
        readonly name: "account";
        readonly type: "address";
        readonly indexed: true;
    }, {
        readonly name: "card";
        readonly type: "bytes";
        readonly indexed: false;
    }];
}];
/** The widest `eth_getLogs` range the public testnet EVM RPCs accept. */
export declare const DEFAULT_LOG_BLOCK_RANGE = 10000n;
declare const CARD_PUBLISHED: {
    readonly type: "event";
    readonly name: "CardPublished";
    readonly anonymous: false;
    readonly inputs: readonly [{
        readonly name: "account";
        readonly type: "address";
        readonly indexed: true;
    }, {
        readonly name: "card";
        readonly type: "bytes";
        readonly indexed: false;
    }];
};
/** Minimal viem public client surface {@link findCard} needs. */
export interface CardReader {
    getBlockNumber(): Promise<bigint>;
    readContract(args: {
        address: Address;
        abi: typeof SEAL_CARDS_ABI;
        functionName: "cardHash";
        args: readonly [Address];
    }): Promise<Hex>;
    getLogs(args: {
        address: Address;
        event: typeof CARD_PUBLISHED;
        args: {
            account: Address;
        };
        fromBlock: bigint;
        toBlock: bigint;
    }): Promise<readonly {
        args: {
            account?: Address;
            card?: Hex;
        };
        blockNumber: bigint | null;
        logIndex: number | null;
    }[]>;
}
/** The bytes published on chain for a card: its JSON, UTF-8 encoded. */
export declare function cardBytes(card: RecipientCard): Uint8Array;
/** `keccak256` of {@link cardBytes}, the value the contract stores in `cardHash`. */
export declare function cardHash(card: RecipientCard | Uint8Array): Hex;
/** Call data for `publishCard(cardBytes(card))`, for any wallet or client that sends it. */
export declare function publishCardData(card: RecipientCard): Hex;
/** Reads a card back from published bytes. Its signature is checked later, against the chain, when sealing. */
export declare function cardFromBytes(bytes: Uint8Array): RecipientCard;
export interface FindCardInput {
    publicClient: CardReader;
    /** The app contract that emits `CardPublished`. */
    contract: Address;
    /** The account, in `0x` or `qor1` form. */
    account: string;
    /** The block the contract was deployed in: the search goes no further back. */
    fromBlock: bigint;
    /** The newest block searched; defaults to the latest. */
    toBlock?: bigint;
    /** Blocks per `eth_getLogs` request; defaults to {@link DEFAULT_LOG_BLOCK_RANGE}. */
    blockRange?: bigint;
}
export interface FoundCard {
    card: RecipientCard;
    hash: Hex;
    blockNumber: bigint;
}
/**
 * Finds the account's newest `CardPublished` card, searching back from `toBlock`, and checks it
 * against the hash the contract stores. Refuses with `CARD_INVALID` when there is no card, when the
 * newest card does not match the stored hash, or when it names another account.
 */
export declare function findCard(input: FindCardInput): Promise<FoundCard>;
export {};
//# sourceMappingURL=cards.d.ts.map