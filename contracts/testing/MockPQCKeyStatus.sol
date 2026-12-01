// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title MockPQCKeyStatus
/// @notice Test double for QoreChain's `pqcKeyStatus` precompile (`0x...0a02`), installed via `hardhat_setCode`.
/// @dev TEST DOUBLE ONLY. Never deploy this contract to a live network. Uses no constructor logic or immutables.
contract MockPQCKeyStatus {
    struct Entry {
        bool registered;
        uint8 algorithmId;
        bytes pubkey;
        bool possessionProven;
    }

    mapping(address => Entry) private entries;

    /// @notice Sets the key status entry returned for `account` in tests.
    /// @param account EVM address whose status is configured.
    /// @param registered Whether a key is registered for `account`.
    /// @param algorithmId PQC algorithm identifier (1 = ML-DSA-87).
    /// @param pubkey Public key bytes returned for `account`.
    /// @param possessionProven Whether the key has proof of possession.
    function setKeyStatus(
        address account,
        bool registered,
        uint8 algorithmId,
        bytes calldata pubkey,
        bool possessionProven
    ) external {
        entries[account] = Entry({
            registered: registered,
            algorithmId: algorithmId,
            pubkey: pubkey,
            possessionProven: possessionProven
        });
    }

    /// @notice Returns the configured key status for `account`.
    /// @param account EVM address to query.
    /// @return registered Whether a key is registered.
    /// @return algorithmId Configured algorithm identifier.
    /// @return pubkey Configured public key bytes.
    /// @return possessionProven Whether proof of possession is set.
    function pqcKeyStatus(
        address account
    ) external view returns (bool registered, uint8 algorithmId, bytes memory pubkey, bool possessionProven) {
        Entry storage entry = entries[account];
        return (entry.registered, entry.algorithmId, entry.pubkey, entry.possessionProven);
    }
}
