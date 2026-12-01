// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title PQText
/// @notice Deterministic formatting helpers for pipe-delimited approval texts matching the TypeScript side byte for byte.
library PQText {
    /// @notice Formats an address as lowercase `"0x"` followed by 40 hexadecimal characters.
    /// @param account EVM address to format.
    /// @return Formatted lowercase hex string.
    function hexAddress(address account) internal pure returns (string memory) {
        return Strings.toHexString(account);
    }

    /// @notice Formats an unsigned integer as base-10 ASCII digits.
    /// @param value Unsigned integer to format.
    /// @return Decimal string representation.
    function decimal(uint256 value) internal pure returns (string memory) {
        return Strings.toString(value);
    }

    /// @notice Formats a 32-byte value as lowercase `"0x"` followed by 64 hexadecimal characters.
    /// @param value Fixed 32-byte value to format.
    /// @return Formatted lowercase hex string.
    function hex32(bytes32 value) internal pure returns (string memory) {
        return Strings.toHexString(uint256(value), 32);
    }

    /// @notice Joins string parts with a single `"|"` separator.
    /// @param parts Ordered list of text segments.
    /// @return Joined string.
    function join(string[] memory parts) internal pure returns (string memory) {
        if (parts.length == 0) {
            return "";
        }
        bytes memory out = bytes(parts[0]);
        for (uint256 i = 1; i < parts.length; ++i) {
            out = bytes.concat(out, "|", bytes(parts[i]));
        }
        return string(out);
    }
}
