import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  VoteOption,
  decodeNativeMessage,
  send,
  textProposal,
  vote,
} from "../../src/native/messages.js";

const SAMPLE_ADDR_A = "qor1pyseeh9dx6jqah4hnkgwpzk3gz4jt2xrxmk26j";
const SAMPLE_ADDR_B = "qor1ju2rkacaxnwmjyctspa3xkhxwkj6jc72k63kvn";

describe("native messages", () => {
  it("encodes and decodes MsgSend", () => {
    const msg = send(SAMPLE_ADDR_A, SAMPLE_ADDR_B, 1_500_000n);
    assert.equal(msg.typeUrl, "/cosmos.bank.v1beta1.MsgSend");
    assert.ok(msg.value instanceof Uint8Array && msg.value.length > 0);

    const decoded = decodeNativeMessage(msg) as {
      fromAddress: string;
      toAddress: string;
      amount: Array<{ denom: string; amount: string }>;
    };
    assert.equal(decoded.fromAddress, SAMPLE_ADDR_A);
    assert.equal(decoded.toAddress, SAMPLE_ADDR_B);
    assert.deepEqual(decoded.amount, [{ denom: "uqor", amount: "1500000" }]);
  });

  it("encodes and decodes MsgVote for every valid option", () => {
    for (const option of [VoteOption.YES, VoteOption.ABSTAIN, VoteOption.NO, VoteOption.NO_WITH_VETO] as const) {
      const msg = vote(56n, SAMPLE_ADDR_A, option, "reason");
      assert.equal(msg.typeUrl, "/cosmos.gov.v1.MsgVote");
      const decoded = decodeNativeMessage(msg) as {
        proposalId: bigint;
        voter: string;
        option: number;
        metadata: string;
      };
      assert.equal(decoded.proposalId, 56n);
      assert.equal(decoded.voter, SAMPLE_ADDR_A);
      assert.equal(decoded.option, option);
      assert.equal(decoded.metadata, "reason");
    }
  });

  it("encodes and decodes MsgSubmitProposal for a text proposal", () => {
    const msg = textProposal(SAMPLE_ADDR_A, "Signal vote", "Summary text", 10_000_000n, {
      metadata: "ipfs://cid",
      expedited: false,
    });
    assert.equal(msg.typeUrl, "/cosmos.gov.v1.MsgSubmitProposal");
    const decoded = decodeNativeMessage(msg) as {
      messages: unknown[];
      initialDeposit: Array<{ denom: string; amount: string }>;
      proposer: string;
      title: string;
      summary: string;
      metadata: string;
      expedited: boolean;
    };
    assert.deepEqual(decoded.messages, []);
    assert.deepEqual(decoded.initialDeposit, [{ denom: "uqor", amount: "10000000" }]);
    assert.equal(decoded.proposer, SAMPLE_ADDR_A);
    assert.equal(decoded.title, "Signal vote");
    assert.equal(decoded.summary, "Summary text");
    assert.equal(decoded.metadata, "ipfs://cid");
    assert.equal(decoded.expedited, false);
  });

  it("refuses zero or negative amounts and invalid vote options", () => {
    assert.throws(() => send(SAMPLE_ADDR_A, SAMPLE_ADDR_B, 0n), /greater than zero/i);
    assert.throws(() => send(SAMPLE_ADDR_A, SAMPLE_ADDR_B, -5n), /greater than zero/i);
    assert.throws(() => textProposal(SAMPLE_ADDR_A, "t", "s", 0n), /greater than zero/i);
    assert.throws(() => vote(1n, SAMPLE_ADDR_A, 0 as never), /vote option/i);
    assert.throws(() => vote(1n, SAMPLE_ADDR_A, 5 as never), /vote option/i);
  });
});
