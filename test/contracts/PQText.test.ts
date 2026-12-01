import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { network } from "hardhat";
import type { Address, Hex } from "viem";

interface VectorField {
  kind: "address" | "uint256" | "bytes32" | "string";
  value: string;
}

interface ApprovalVector {
  name: string;
  appVersion: string;
  action: string;
  fields: VectorField[];
  expected: string;
}

interface VectorFile {
  chainId: string;
  vectors: ApprovalVector[];
}

const vectorFile: VectorFile = JSON.parse(
  fs.readFileSync(path.resolve("test/vectors/approval-text.json"), "utf8"),
);

describe("PQText", async () => {
  const { viem } = await network.create();
  const harness = await viem.deployContract("PQHarness");

  for (const vec of vectorFile.vectors) {
    it(`matches shared vector: ${vec.name}`, async () => {
      const parts: string[] = [vec.appVersion, vec.action, vectorFile.chainId];
      for (const field of vec.fields) {
        if (field.kind === "address") {
          parts.push(await harness.read.hexAddress([field.value as Address]));
        } else if (field.kind === "uint256") {
          parts.push(await harness.read.decimal([BigInt(field.value)]));
        } else if (field.kind === "bytes32") {
          parts.push(await harness.read.hex32([field.value as Hex]));
        } else {
          parts.push(field.value);
        }
      }
      const joined = await harness.read.join([parts]);
      assert.equal(joined, vec.expected);
    });
  }

  it("joins empty array to empty string", async () => {
    assert.equal(await harness.read.join([[]]), "");
  });
});
