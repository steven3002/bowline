import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  MAX_APPROVAL_TEXT_BYTES,
  approvalText,
  assertValidApprovalText,
  type TypedApprovalField,
} from "../../src/approval/text.js";

interface ApprovalVector {
  name: string;
  appVersion: string;
  action: string;
  fields: TypedApprovalField[];
  expected: string;
}

interface VectorFile {
  chainId: string;
  vectors: ApprovalVector[];
}

const vectorFile: VectorFile = JSON.parse(
  fs.readFileSync(path.resolve("test/vectors/approval-text.json"), "utf8"),
);

describe("approvalText (TypeScript)", () => {
  for (const vec of vectorFile.vectors) {
    it(`matches shared vector: ${vec.name}`, () => {
      const actual = approvalText(vec.appVersion, vec.action, vec.fields, {
        evmChainId: vectorFile.chainId,
      });
      assert.equal(actual, vec.expected);
    });
  }

  it("refuses empty text", () => {
    assert.throws(() => assertValidApprovalText(""), /empty/i);
  });

  it("refuses text starting with qorechain-", () => {
    assert.throws(() => approvalText("qorechain-app", "attest", []), /reserved prefix/i);
    assert.throws(() => assertValidApprovalText("qorechain-msg-v1|forged"), /reserved prefix/i);
  });

  it("enforces the 4,096 UTF-8 byte ceiling", () => {
    const exact = "a".repeat(MAX_APPROVAL_TEXT_BYTES);
    assert.equal(assertValidApprovalText(exact).length, MAX_APPROVAL_TEXT_BYTES);

    const tooLongAscii = "a".repeat(MAX_APPROVAL_TEXT_BYTES + 1);
    assert.throws(() => assertValidApprovalText(tooLongAscii), /4096/);

    // 1,365 three-byte characters = 4,095 bytes (valid); + two-byte char = 4,097 bytes (invalid)
    const multiByteOk = "日".repeat(1365);
    assert.equal(assertValidApprovalText(multiByteOk).length, 4095);
    const multiByteTooLong = `${multiByteOk}é`;
    assert.throws(() => assertValidApprovalText(multiByteTooLong), /4096/);
  });
});
