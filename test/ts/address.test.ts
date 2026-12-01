import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evmAddress, nativeAddress } from "../../src/address/convert.js";

const KNOWN_PAIRS: ReadonlyArray<{ hex: string; checksummed: string; bech32: string }> = [
  {
    hex: "0x0000000000000000000000000000000000000000",
    checksummed: "0x0000000000000000000000000000000000000000",
    bech32: "qor1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq8ghujl",
  },
  {
    hex: "0x97143b771d34ddb9130b807b135ae675a5a963ca",
    checksummed: "0x97143B771D34ddb9130b807b135Ae675A5a963CA",
    bech32: "qor1ju2rkacaxnwmjyctspa3xkhxwkj6jc72k63kvn",
  },
  {
    hex: "0xabcdef0123456789abcdef0123456789abcdef01",
    checksummed: "0xabCDeF0123456789AbcdEf0123456789aBCDEF01",
    bech32: "qor140x77qfrg4ncn27dauqjx3t83x4ummcpzyk8pu",
  },
];

describe("address conversion (0x <-> qor1)", () => {
  for (const pair of KNOWN_PAIRS) {
    it(`converts ${pair.checksummed} <-> ${pair.bech32}`, () => {
      assert.equal(nativeAddress(pair.hex), pair.bech32);
      assert.equal(nativeAddress(pair.checksummed), pair.bech32);
      assert.equal(nativeAddress(pair.bech32), pair.bech32);
      assert.equal(evmAddress(pair.bech32), pair.checksummed);
      assert.equal(evmAddress(pair.hex), pair.checksummed);
    });
  }

  it("refuses invalid addresses and foreign bech32 prefixes", () => {
    assert.throws(() => nativeAddress("not-an-address"));
    assert.throws(() => nativeAddress("cosmos1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqnrql8a"));
    assert.throws(() => evmAddress("0x1234"));
  });
});
