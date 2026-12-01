// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title MockPQCVerify
/// @notice Test double for QoreChain's `pqcVerify` precompile (`0x...0a01`), installed via `hardhat_setCode`.
/// @dev TEST DOUBLE ONLY. Never deploy this contract to a live network. Accepts only pre-verified input digests.
contract MockPQCVerify {
    mapping(bytes32 => bool) private verified;

    /// @notice Marks `keccak256(abi.encode(pubkey, signature, message))` as verified in tests.
    /// @param digest Hash of the ABI-encoded `(pubkey, signature, message)` tuple verified off-chain.
    function registerVerified(bytes32 digest) external {
        verified[digest] = true;
    }

    /// @notice Clears a previously registered verification digest in tests.
    /// @param digest Hash to revoke.
    function revokeVerified(bytes32 digest) external {
        verified[digest] = false;
    }

    /// @notice Returns true only when `keccak256(abi.encode(pubkey, signature, message))` was pre-registered.
    /// @param pubkey Public key bytes.
    /// @param signature Signature bytes.
    /// @param message Signed message bytes.
    /// @return valid True if the input digest was registered as verified.
    function pqcVerify(
        bytes calldata pubkey,
        bytes calldata signature,
        bytes calldata message
    ) external view returns (bool valid) {
        return verified[keccak256(abi.encode(pubkey, signature, message))];
    }
}
