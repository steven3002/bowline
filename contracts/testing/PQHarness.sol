// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQApproval} from "../approval/PQApproval.sol";
import {PQText} from "../approval/PQText.sol";

/// @title PQHarness
/// @notice Test harness exposing `PQApproval` and `PQText` internal library functions to TypeScript tests.
contract PQHarness {
    /// @notice Calls `PQApproval.verify` with the supplied arguments.
    /// @param signer Account whose registered ML-DSA-87 key must verify the approval.
    /// @param cosmosChainId Cosmos chain identifier bound into the signed message.
    /// @param text Approval text bytes.
    /// @param pqSignature Raw ML-DSA-87 signature bytes.
    /// @return keyHash Hash of the verified ML-DSA-87 public key.
    function verify(
        address signer,
        string memory cosmosChainId,
        bytes memory text,
        bytes memory pqSignature
    ) external view returns (bytes32 keyHash) {
        return PQApproval.verify(signer, cosmosChainId, text, pqSignature);
    }

    /// @notice Exposes `PQText.hexAddress`.
    /// @param account EVM address to format.
    /// @return Lowercase hex address string.
    function hexAddress(address account) external pure returns (string memory) {
        return PQText.hexAddress(account);
    }

    /// @notice Exposes `PQText.decimal`.
    /// @param value Unsigned integer to format.
    /// @return Base-10 string.
    function decimal(uint256 value) external pure returns (string memory) {
        return PQText.decimal(value);
    }

    /// @notice Exposes `PQText.hex32`.
    /// @param value Fixed 32-byte value to format.
    /// @return Lowercase hex string.
    function hex32(bytes32 value) external pure returns (string memory) {
        return PQText.hex32(value);
    }

    /// @notice Exposes `PQText.join`.
    /// @param parts Ordered segments to join.
    /// @return Pipe-delimited string.
    function join(string[] memory parts) external pure returns (string memory) {
        return PQText.join(parts);
    }
}
