// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IQorePQC} from "../precompiles/IQorePQC.sol";

/// @title PQApproval
/// @notice Verifies an account's ML-DSA-87 approval over a domain-separated text using QoreChain's PQC precompiles.
/// @dev Stateless library. Nonces, expiries, and replay protection belong to calling contracts.
library PQApproval {
    /// @notice Address of the PQC signature verification precompile.
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;

    /// @notice Address of the PQC key status precompile.
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    /// @notice Expected byte length of an ML-DSA-87 signature.
    uint256 internal constant ML_DSA_87_SIGNATURE_LENGTH = 4627;

    /// @notice Algorithm identifier for ML-DSA-87 on QoreChain.
    uint8 internal constant ALGORITHM_ML_DSA_87 = 1;

    /// @notice Reserved prefix that arbitrary signed texts must not start with.
    bytes10 private constant RESERVED_PREFIX = "qorechain-";

    /// @notice Thrown when the signature byte length is not 4,627 bytes.
    /// @param length Actual byte length supplied.
    error BadSignatureLength(uint256 length);

    /// @notice Thrown when the text starts with the reserved "qorechain-" prefix.
    error ReservedPrefix();

    /// @notice Thrown when the signer has no registered post-quantum key.
    error KeyNotRegistered();

    /// @notice Thrown when the signer's registered algorithm is not ML-DSA-87 (1).
    /// @param algorithmId Registered algorithm identifier.
    error UnsupportedAlgorithm(uint8 algorithmId);

    /// @notice Thrown when the signer's registered key lacks proof of possession.
    error PossessionNotProven();

    /// @notice Thrown when the ML-DSA-87 signature does not verify against the prefixed text.
    error BadSignature();

    /// @notice Thrown when a precompile call succeeds with empty return data (inactive precompile).
    /// @param precompile Address of the inactive precompile.
    error PrecompileInactive(address precompile);

    /// @notice Thrown when a low-level call to a precompile reverts.
    /// @param precompile Address of the precompile that reverted.
    error PrecompileCallFailed(address precompile);

    /// @notice Verifies `signer`'s ML-DSA-87 signature over `"qorechain-msg-v1|" + cosmosChainId + "|" + text`.
    /// @param signer Account whose registered, possession-proven ML-DSA-87 key must match.
    /// @param cosmosChainId Cosmos chain identifier bound into the signed message (for example `"qorechain-diana"`).
    /// @param text Approval text bytes that must not begin with `"qorechain-"`.
    /// @param pqSignature Raw 4,627-byte ML-DSA-87 signature.
    /// @return keyHash `keccak256` hash of the signer's registered ML-DSA-87 public key.
    function verify(
        address signer,
        string memory cosmosChainId,
        bytes memory text,
        bytes memory pqSignature
    ) internal view returns (bytes32 keyHash) {
        if (pqSignature.length != ML_DSA_87_SIGNATURE_LENGTH) {
            revert BadSignatureLength(pqSignature.length);
        }

        if (_hasReservedPrefix(text)) {
            revert ReservedPrefix();
        }

        (bool statusOk, bytes memory statusData) =
            PQC_KEY_STATUS.staticcall(abi.encodeCall(IQorePQC.pqcKeyStatus, (signer)));
        if (!statusOk) {
            revert PrecompileCallFailed(PQC_KEY_STATUS);
        }
        if (statusData.length == 0) {
            revert PrecompileInactive(PQC_KEY_STATUS);
        }

        (bool registered, uint8 algorithmId, bytes memory pubkey, bool proven) =
            abi.decode(statusData, (bool, uint8, bytes, bool));

        if (!registered) {
            revert KeyNotRegistered();
        }
        if (algorithmId != ALGORITHM_ML_DSA_87) {
            revert UnsupportedAlgorithm(algorithmId);
        }
        if (!proven) {
            revert PossessionNotProven();
        }

        bytes memory signed = bytes.concat("qorechain-msg-v1|", bytes(cosmosChainId), "|", text);

        (bool verifyOk, bytes memory verifyData) =
            PQC_VERIFY.staticcall(abi.encodeCall(IQorePQC.pqcVerify, (pubkey, pqSignature, signed)));
        if (!verifyOk) {
            revert PrecompileCallFailed(PQC_VERIFY);
        }
        if (verifyData.length == 0) {
            revert PrecompileInactive(PQC_VERIFY);
        }

        bool valid = abi.decode(verifyData, (bool));
        if (!valid) {
            revert BadSignature();
        }

        return keccak256(pubkey);
    }

    function _hasReservedPrefix(bytes memory text) private pure returns (bool) {
        if (text.length < 10) {
            return false;
        }
        bytes10 head;
        assembly ("memory-safe") {
            head := mload(add(text, 0x20))
        }
        return head == RESERVED_PREFIX;
    }
}
