# Bowline

Shared post-quantum approval and QoreX helper library for QoreChain applications (v0.3.0).

`bowline` provides:
- **Solidity libraries** (`IQorePQC`, `PQApproval`, `PQText`) and local Hardhat 3 test doubles (`MockPQCVerify`, `MockPQCKeyStatus`) for checking ML-DSA-87 approvals against QoreChain's PQC precompiles.
- **Browser-safe TypeScript helpers** (`bowline`) for QoreX detection, `signArbitrary` text approvals, `signAndBroadcast` native transactions, protobuf message encoding (`send`, `vote`, `textProposal`), `0x` <-> `qor1` address conversion, deterministic approval-text formatting, and `pqcKeyStatus` reads.
- **An agent module** (`bowline/agent`, Node only) that links an agent key with an on-chain spending rule, spends inside that rule from Node, keeps the agent's own EVM window scoped and checks signed owner instructions.
- **A seal module** (`bowline/seal`, browser and Node; `bowline/seal/node`, Node only) that registers an account's ML-KEM-1024 key, publishes and finds recipient cards, seals files to accounts and opens them with a key file.
- **Hardhat 3 testing helpers** (`bowline/testing`) that install the precompile test doubles with `hardhat_setCode` and sign real ML-DSA-87 approvals in tests.

`bowline` holds no keys and no secrets and makes no network calls except those explicitly invoked by the caller.

## Install

Pinned git tag (once published):

```json
{
  "dependencies": {
    "bowline": "github:steven3002/bowline#v0.3.0"
  }
}
```

Local development path (pnpm):

```json
{
  "dependencies": {
    "bowline": "link:../bowline"
  }
}
```

Pin `#v0.1.0` if you need only the approval helpers; `bowline/agent` needs `#v0.2.0` or later, and `bowline/seal` needs `#v0.3.0`.

`viem` (`>=2.47.6 <3.0.0`) is a peer dependency and is already provided by QoreChain's Hardhat and `viem-wagmi` templates.

## Solidity usage

Import `PQApproval` (and optionally `PQText` or `IQorePQC`) directly from the package:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQApproval} from "bowline/contracts/approval/PQApproval.sol";
import {PQText} from "bowline/contracts/approval/PQText.sol";

contract ExampleConsumer {
    function verifyApproval(
        address signer,
        string calldata cosmosChainId,
        bytes calldata text,
        bytes calldata pqSignature
    ) external view returns (bytes32 keyHash) {
        return PQApproval.verify(signer, cosmosChainId, text, pqSignature);
    }
}
```

### `PQApproval.verify`

`PQApproval.verify(signer, cosmosChainId, text, pqSignature)` is stateless (nonces, expiries, and replay protection belong to the calling contract) and performs these checks in order:

1. Requires `pqSignature.length == 4627`, otherwise reverts `BadSignatureLength(length)`.
2. Rejects any `text` starting with `"qorechain-"`, otherwise reverts `ReservedPrefix()`.
3. Calls `pqcKeyStatus(signer)` at `0x0000000000000000000000000000000000000a02` using a low-level `staticcall`. Fails closed with `PrecompileCallFailed` on revert or `PrecompileInactive` on empty return data.
4. Requires `registered == true` (`KeyNotRegistered()`), `algorithmId == 1` (`UnsupportedAlgorithm(algorithmId)`), and `possessionProven == true` (`PossessionNotProven()`). Proof of possession is mandatory so an unproven key registration cannot authorize actions.
5. Rebuilds `"qorechain-msg-v1|" + cosmosChainId + "|" + text` and calls `pqcVerify(pubkey, pqSignature, signed)` at `0x0000000000000000000000000000000000000a01` (empty context string). Fails closed with `PrecompileCallFailed` or `PrecompileInactive`, and reverts `BadSignature()` unless `pqcVerify` returns `true`.
6. Returns `keccak256(pubkey)`.

### Approval text rules (`PQText`)

`PQText` provides `hexAddress(address)` (lowercase `0x` + 40 hex), `decimal(uint256)`, `hex32(bytes32)` (lowercase `0x` + 64 hex), and `join(string[])` with `|`. Its output matches `approvalText` on the TypeScript side byte for byte.

## TypeScript usage

All browser-safe helpers are exported from `"bowline"`:

```ts
import {
  approvalText,
  detectQorex,
  evmAddress,
  keyStatus,
  nativeAddress,
  send,
  sendNative,
  signText,
  textProposal,
  vote,
  VoteOption,
} from "bowline";
```

- **`detectQorex()`** — returns `{ present, canSignText, canSendNative, capabilities }` from `window.qorex.native`, including the method-presence fallback for QoreX app 1.2.0.
- **`approvalText(appVersion, action, fields, options?)`** — builds `[appVersion, action, "9800", ...fields].join("|")` with lowercase `0x` addresses/hashes and decimal numbers. Refuses empty strings, `"qorechain-"` prefixes, and texts longer than 4,096 UTF-8 bytes.
- **`signText({ chainId, signer, text })`** — calls `window.qorex.native.signArbitrary`, validates the 4,627-byte ML-DSA-87 signature, returns `{ text, pqSignature, pqSignatureHex, raw }`, and maps QoreX errors (`4001`, `4100` `pqc-key-missing`, coin-118 EVM refusal, `4200`, `4902`) to plain English.
- **`sendNative({ chainId, messages, memo?, gasLimit? })`** — validates 1–32 messages and memos up to 256 UTF-8 bytes, calls `window.qorex.native.signAndBroadcast`, returns `{ txHash, code, height }`, and throws a plain-English `QorexError` including the numeric code on non-zero `code`.
- **`send(from, to, amountUqor)`**, **`vote(proposalId, voter, option)`**, **`textProposal(proposer, title, summary, depositUqor)`** — encode `/cosmos.bank.v1beta1.MsgSend`, `/cosmos.gov.v1.MsgVote`, and `/cosmos.gov.v1.MsgSubmitProposal` to `{ typeUrl, value: Uint8Array }`. Amounts are in `uqor` (`1 QOR = 1,000,000 uqor`).
- **`nativeAddress(address)` / `evmAddress(address)`** — convert between `0x...` (EIP-55 checksummed) and `qor1...` for the same 20 bytes.
- **`keyStatus(publicClient, address)`** — reads `0x...0a02` via viem `readContract` without `stateOverride`, throwing `PrecompileInactiveError` if the precompile returns empty data (`0x`).

## Testing usage (Hardhat 3)

Add Bowline's two test doubles to `solidity.npmFilesToBuild` in your `hardhat.config.ts`:

```ts
export default defineConfig({
  plugins: [hardhatToolboxViemPlugin],
  solidity: {
    npmFilesToBuild: [
      "bowline/contracts/testing/MockPQCVerify.sol",
      "bowline/contracts/testing/MockPQCKeyStatus.sol",
    ],
    profiles: {
      default: { version: "0.8.28" },
    },
  },
});
```

Install the doubles and sign real ML-DSA-87 approvals in your Hardhat 3 tests:

```ts
import { artifacts, network } from "hardhat";
import { stringToHex } from "viem";
import { createPreVerifiedSigner, installPqcMocks } from "bowline/testing";

const { viem, provider } = await network.create();
await installPqcMocks({ provider, artifacts });

const [wallet] = await viem.getWalletClients();
const signer = await createPreVerifiedSigner({
  walletClient: wallet,
  signer: wallet.account.address,
});

const text = "myapp/v1|action|9800|1";
const approval = await signer.sign("qorechain-diana", text);
```

`MockPQCVerify` accepts only `keccak256(abi.encode(pubkey, signature, message))` digests registered after real ML-DSA-87 verification in TypeScript, so a contract rebuilding wrong bytes fails in tests just as it would on chain. Never deploy `MockPQCVerify` or `MockPQCKeyStatus` to a live network.

## Agent module (`bowline/agent`, Node only)

`bowline/agent` lets a server-side agent spend from an owner's account inside limits the chain itself enforces. It runs in Node (a script or a serverless function), never in the browser: the main `bowline` entry does not import it. It holds no keys; you pass signers built from secrets you keep in environment variables.

### The three keys

- **Owner account** (secp256k1 + ML-DSA-87): holds the money, links the agent and writes the rule. Its keys are needed only to link, revoke and re-link.
- **Agent key** (ed25519): signs each spending request. It holds no money and can do only what the rule allows.
- **Agent account** (secp256k1 + ML-DSA-87, with its own small balance): relays the agent's requests and pays their fees. It also holds the agent's own EVM window.

### Signers

Every function that sends a transaction takes an `AgentTxSigner`: `{ address, signAndBroadcast(messages, memo?) }`, resolving with the delivered transaction (`code`, `transactionHash`, `events`, `msgResponses`). With `@qorechain/sdk` and `@cosmjs/stargate`:

```ts
import { StargateClient } from "@cosmjs/stargate";
import { EthNativeSigner, deriveUnifiedAccount } from "@qorechain/sdk";
import type { AgentTxSigner } from "bowline/agent";

const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";

export async function accountSigner(mnemonic: string, gas = 400_000): Promise<AgentTxSigner> {
  const account = await deriveUnifiedAccount(mnemonic, 0);
  const signer = new EthNativeSigner(account, { signMode: "hybrid", rest: REST });
  return {
    address: account.cosmos,
    async signAndBroadcast(messages, memo) {
      const a = (await (await fetch(`${REST}/cosmos/auth/v1beta1/accounts/${account.cosmos}`)).json()) as {
        account: { account_number?: string; sequence?: string; base_account?: { account_number: string; sequence: string } };
      };
      const base = a.account.base_account ?? a.account;
      const transport = await StargateClient.connect(RPC);
      try {
        return await signer.signAndBroadcast(transport, {
          chainId: "qorechain-diana",
          accountNumber: BigInt(base.account_number ?? 0),
          sequence: BigInt(base.sequence ?? 0),
          messages,
          memo,
          fee: { amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.15)) }], gas: String(gas) },
        });
      } finally {
        transport.disconnect();
      }
    },
  };
}
```

The agent key is any ed25519 signer of the shape `{ publicKey: Uint8Array, signMessage(bytes) }`, for example with `@noble/curves`:

```ts
import { ed25519 } from "@noble/curves/ed25519";

const seed = Uint8Array.from(Buffer.from(process.env.AGENT_ED25519_SEED!, "hex"));
const agentKey = { publicKey: ed25519.getPublicKey(seed), signMessage: async (m: Uint8Array) => ({ signature: ed25519.sign(m, seed) }) };
```

### `linkAgent`

Links the agent key to the owner's account for the `evm` permission, with one spending rule (per-transaction and daily limits in `uqor`, `uqor` only, and the contract calls it may make), in one transaction signed by the owner. It first checks that the agent module is switched on. It refuses a disabled rule or a missing limit, any permission other than `evm`, an empty call list and an expiry more than 30 days away. The rule replaces every rule the account had.

```ts
import { linkAgent, MAX_LINK_TTL_SECONDS } from "bowline/agent";

const { txHash, expiryUnix } = await linkAgent({
  rest: REST,
  chainId: "qorechain-diana",
  owner: await accountSigner(process.env.OWNER_MNEMONIC!),
  agentKey,
  contract: "0xYourContract",
  selectors: ["0x0c11dedd"],
  perTxUqor: 1_000_000n,
  dailyUqor: 2_000_000n,
  expiryUnix: Math.floor(Date.now() / 1000) + MAX_LINK_TTL_SECONDS - 600,
});
```

Run it from a setup tool on the owner's own machine: the owner's mnemonic should never reach the agent's server.

### `executeAsAgent`

Calls the contract from the owner's account: the agent key signs the request (the v2 digest, which binds the gas limit) with the key's own nonce, and the agent account relays it and pays the fee. It returns `{ txHash, success, reason, chainReason, error, nonce, executions }`.

```ts
import { executeAsAgent } from "bowline/agent";
import { encodeFunctionData, parseEther } from "viem";

const out = await executeAsAgent({
  rest: REST,
  chainId: "qorechain-diana",
  owner: "qor1owner...",
  agentKey,
  relayer: await accountSigner(process.env.AGENT_ACCOUNT_MNEMONIC!),
  to: "0xYourContract",
  valueWei: parseEther("0.5"),
  data: encodeFunctionData({ abi, functionName: "pay", args: [recipient] }),
  gasLimit: 100_000,
});
if (!out.success) console.log(out.reason); // e.g. "The payment is over the agent's daily limit: 0.3 QOR left today ..."
```

A refusal by the rule is returned as `success: false`, never thrown. A transaction the chain rejects outright throws an `AgentError`; a stale nonce is read again and retried once.

### `readExecution` and `parseExecution`

`readExecution({ rest, txHash })` fetches a transaction over REST and reads its agent executions; `parseExecution(tx)` does the same for a transaction you already hold. A code-0 transaction whose execution failed is reported as `success: false`.

### Errors

`AgentError` has a `kind` and, when the chain gave one, a `code`: `abstractaccount` 5 (`limit`, with `leftTodayUqor` for a daily-limit refusal), 6 (`expired`), 9 (`disabled`), 10 (`not-allowed`), 11 (`stale-nonce`) and `pqc` 21 (`relayer-signature`, the relayer's own signature). Refusals inside a code-0 transaction carry only the chain's reason text; the code is read from it.

### `ensureWindow`

Keeps the agent account's own EVM window open and scoped, for EVM transactions the agent sends from its own account (not needed for `executeAsAgent`). It opens a new window when there is none, it expired, it is scoped differently, or fewer blocks, transactions or value are left than the thresholds you pass. The allowed targets are never empty.

```ts
import { ensureWindow } from "bowline/agent";

const { renewed, window } = await ensureWindow({
  rest: REST,
  account: await accountSigner(process.env.AGENT_ACCOUNT_MNEMONIC!),
  allowedTargets: ["0xYourContract"],
  blocks: 1_000,
  maxTxs: 10,
  maxValueUqor: 200_000n,
  thresholds: { minBlocks: 100, minTxs: 2, minValueUqor: 20_000n },
});
```

A new window replaces the old one and advances the account's EVM nonce: read the nonce after `ensureWindow` returns.

### `checkInstruction`

Checks a text the owner signed in QoreX (`signText`): both signature layers against the owner's registered ML-DSA-87 key with `verifyMessageWithChain`, a proven possession, then the app, the action, chain id 9800 and an expiry in the future. Checking that the instruction's nonce is unused is up to you.

```ts
import { checkInstruction } from "bowline/agent";

const { fields } = await checkInstruction({
  rest: REST,
  chainId: "qorechain-diana",
  signer: ownerAddress,
  text,
  signature,
  app: "myapp-v1",
  action: "pause",
});
```

### Limits of the agent module

- **Testnet only:** agents (`x/abstractaccount`) are switched on on `qorechain-diana` and off on mainnet.
- **QoreX cannot link keys yet:** the owner links the agent with a setup tool, not from QoreX.
- **Refusals look like successes:** a refused execution is a code-0 transaction; read `success`, never the code alone.
- **Windows:** at most 17,280 blocks (about 5 hours on testnet), 1,000 transactions and 16 targets; the window's value counts each transaction's value plus its maximum fee.
- **Link expiry:** at most 30 days (2,592,000 seconds), measured from the block time of the link; re-link before it expires.
- **Daily limits** reset per UTC day; refused attempts do not count towards them.

## Seal module (`bowline/seal`, browser and Node; `bowline/seal/node`, Node only)

The seal module encrypts a file to QoreChain accounts so that only their owners can open it. It uses `@qorechain/qoreseal` in hybrid mode: ML-KEM-1024 (FIPS 203) combined with X25519, so a file stays private while either one holds. Sealing and opening run in the browser or in Node. Registering a key needs the account's mnemonic, so it lives in `bowline/seal/node` and runs only in a setup tool on the account owner's own machine. The main `bowline` entry does not import either.

```ts
import { findCard, sealTo, openWithKeyFile, parseSealKeyFile } from "bowline/seal"; // browser and Node
import { registerSealKey, sealKeyFileFromMnemonic } from "bowline/seal/node";     // Node only
```

### Key files

A key file is the account's 32-byte encryption seed and nothing else:

```json
{ "kind": "bowline-seal-key", "version": 1, "address": "qor1…", "chainId": "qorechain-diana", "index": 0, "seed": "<64 hex>" }
```

- **What it holds:** the seed from `sealSeedFromMnemonic({ mnemonic, index })`. Both of the account's encryption key pairs come from it (`sealKeysFromSeed`), byte for byte the keys `deriveSealKeys` gives for that index. It never holds a mnemonic: `parseSealKeyFile` refuses a file with any other field.
- **Where it stays:** on the user's own device. Whoever holds it can open everything sealed to the account's current key. The browser reads it locally (a file input) and never uploads it. It is saved as `<qor1 address>.sealkey.json` (`sealKeyFileName`).
- **Making it again:** a lost key file is made again from the same mnemonic and the `index` it recorded:

  ```ts
  const file = sealKeyFileFromMnemonic({ mnemonic, address, chainId: "qorechain-diana", index });
  ```

### Registering (`registerSealKey`, Node only)

```ts
import { StargateClient } from "@cosmjs/stargate";
import { registerSealKey, sealKeyFileName, sealKeyFileText } from "bowline/seal/node";

const transport = await StargateClient.connect("https://rpc-testnet.qore.host");
const out = await registerSealKey({
  mnemonic: process.env.MNEMONIC!,                 // the words of the account QoreX shows
  expectedAddress: "qor1…",                       // that account's address in QoreX; registration stops if the words give another one
  chainId: "qorechain-diana",
  rest: "https://api-testnet.qore.host",
  transport,
});
transport.disconnect();
writeFileSync(sealKeyFileName(out.address), sealKeyFileText(out.keyFile), { mode: 0o600 });
writeFileSync("card.json", JSON.stringify(out.card));
```

It derives the account the way QoreX does for a MetaMask-style account (`m/44'/60'/0'/0/<accountIndex>`), registers the account's ML-DSA-87 key first if it has none (one classical transaction with its proof of possession), then registers the ML-KEM-1024 key in a hybrid-signed transaction, reads it back from `GET /qorechain/pqc/v1/kem/<address>`, and signs the recipient card with both signing keys. It returns the card, the key file and the transaction hashes. Running it again with the same key sends nothing. On testnet the ML-DSA-87 registration used about 298,000 gas and the ML-KEM-1024 one about 268,000; the defaults (`DEFAULT_REGISTER_GAS`) are about twice that, at 0.15 uqor per unit of gas.

- `accountIndex` (default 0) picks the account; `sealIndex` (default: the account index) picks the key. Each account of one mnemonic therefore gets its own key. To rotate, register again with a new `sealIndex` that no other account of the same mnemonic uses: the new key replaces the old one on chain, the old card stops verifying, and old files still open with the old key file.
- A refused transaction throws `SealRegistrationError` with `step` (`pqc-key` or `kem-key`), the chain's `code` and a plain-English message.

### Publishing and finding cards

The chain stores only the ML-KEM key. The recipient card carries the X25519 key and is signed by the account, so senders take it from the app's contract, which stores its hash and emits it:

```solidity
mapping(address => bytes32) public cardHash;
event CardPublished(address indexed account, bytes card);

function publishCard(bytes calldata card) external {
    cardHash[msg.sender] = keccak256(card);
    emit CardPublished(msg.sender, card);
}
```

- **Publishing:** send `publishCard(cardBytes(card))` from the account, for example with QoreX. `publishCardData(card)` gives the call data, and `SEAL_CARDS_ABI` the ABI.
- **Size and gas (testnet bench):** a card is 6,758 bytes of JSON (6,852 bytes of call data). A first `publishCard` used 211,634 gas with a 350,964 limit (`eth_estimateGas` said 292,470). Three transactions sent with a 900,000 limit were each charged exactly 450,000, so set the limit near the estimate rather than far above it.
- **Finding:** `findCard` reads the account's newest `CardPublished` event and checks it against the stored hash:

  ```ts
  const { card } = await findCard({ publicClient, contract, account: "0x…", fromBlock: deployBlock });
  ```

  It searches back from the latest block in steps of 10,000 blocks (the widest `eth_getLogs` range the public testnet RPCs accept) and stops at `fromBlock`, the block the contract was deployed in. It refuses, with `CARD_INVALID`, an account that has not published a card, a newest card that doesn't match the stored hash, and a card that names another account. The public RPC is load-balanced, and right after a publish one of its nodes can still answer an older head (seen once on testnet, one block behind), so a card published in the last block or two can be refused as `not-found` or `hash-mismatch`: wait for the next block and call `findCard` again.

### Sealing and opening

```ts
const envelope = await sealTo({
  rest: "https://api-testnet.qore.host",
  chainId: "qorechain-diana",
  purpose: "testamur/v1",                   // <app>/v<n>
  recipients: [{ address, card }],
  plaintext: fileBytes,
  maxBytes: 5 * 1024 * 1024,                // the app's own limit
});
const text = envelopeToText(envelope);      // "qoreseal:…", if the envelope travels as text

const bytes = openWithKeyFile({ chainId: "qorechain-diana", purpose: "testamur/v1", envelope, keyFile });
```

- `sealTo` always uses hybrid mode. For each recipient it reads the ML-KEM key from the chain and checks the card against the keys registered there; a stale or foreign card is refused with `CARD_INVALID`.
- The purpose is sealed in: an envelope made for `testamur/v1` does not open as another app's.
- `openWithKeyFile` takes the envelope as bytes or text. An envelope that was changed, or that was sealed to someone else, is refused with the message “This file was changed or isn't for you.” (`DECRYPTION_FAILED` or `NOT_A_RECIPIENT`). Input that isn't an envelope gets “This is not a sealed file.”
- Every failure is a `QoreSealError` with a stable `code`, re-exported from `bowline/seal`.

### Limits of the seal module

- **Testnet only:** the KEM key registry is live on `qorechain-diana`; on mainnet it arrives with the v3.2.5 upgrade.
- **QoreX can't register encryption keys yet:** QoreX refuses encryption-key messages started by a dApp, so registration runs in a Node setup tool with the account's mnemonic. The account's other transactions, such as `publishCard`, can still come from QoreX.
- **Size:** each recipient adds 1,664 bytes, plus 56 bytes per envelope (`envelopeSize`); at most 1,024 recipients per envelope.
- **What stays public:** QoreSeal hides the content only. Who sent a file to whom, its size and the number of recipients stay visible. Envelopes are not signed: sign them separately when the sender must be proven.

## Limits

- **Testnet only:** QoreChain's PQC precompiles (`0x...0a01` and `0x...0a02`) are active on testnet (`qorechain-diana` / EVM chain 9800) only.
- **Approval texts:** 1 to 4,096 UTF-8 bytes and must never begin with `"qorechain-"`.
- **EVM lane accounts:** QoreX signs EVM transactions only for accounts imported from MetaMask (SLIP-44 coin type 60).
- **No state overrides on precompile reads:** never pass `stateOverride` to `eth_call` on `0x...0a01` or `0x...0a02`.
- **No network assumption:** `cosmosChainId` is always passed by the caller.

## Credits

- `contracts/precompiles/IQorePQC.sol` is copied from `qorechain/qorechain-core` (MIT License).
- Message-signing byte framing follows the QoreSign `message-signing-v1` specification.
- `contracts/approval/PQText.sol` uses OpenZeppelin Contracts `Strings` (`@openzeppelin/contracts` 5.6.1, MIT License).
- The agent module follows the code patterns of the Build Before Q-Day Workshop 2 agent (`qorechain/build-before-qday`, `workshop-2/02-pq-agent`, Apache-2.0): the three keys, the possession-proof link, the linked key's nonce and reading refusals with `decodeAuthenticatorExecutions`.
- The seal module is built on `@qorechain/qoreseal` (0.1.0, Apache-2.0) and follows the code patterns of the Build Before Q-Day Workshop 3 QoreSeal demo (`qorechain/build-before-qday`, `workshop-3/01-qoreseal`, Apache-2.0): registering the ML-DSA-87 key before the ML-KEM-1024 key, the signed recipient card, `sealToAddresses` with each card, and re-deriving keys from the mnemonic and an index.
- Built on `@qorechain/sdk` (0.14.0, Apache-2.0), `@qorechain/qoresign` (0.2.0, Apache-2.0), `@qorechain/qoreseal` (0.1.0, Apache-2.0) and `@qorechain/pqc` (0.2.3, Apache-2.0).

## License

MIT
