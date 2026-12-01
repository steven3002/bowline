export {
  detectQorex,
  type QorexDetection,
  type QorexNativeProvider,
  type QorexWindowLike,
} from "./qorex/detect.js";

export {
  QorexError,
  formatNativeBroadcastError,
  mapQorexError,
} from "./qorex/errors.js";

export {
  parseSignArbitraryResult,
  signText,
  type SignTextArgs,
  type SignedTextResult,
} from "./qorex/signText.js";

export {
  MAX_NATIVE_MEMO_BYTES,
  MAX_NATIVE_MESSAGES,
  sendNative,
  type SendNativeArgs,
  type SendNativeResult,
} from "./qorex/sendNative.js";

export {
  VoteOption,
  decodeNativeMessage,
  send,
  textProposal,
  vote,
  type NativeMessage,
  type TextProposalOptions,
  type VoteOptionValue,
} from "./native/messages.js";

export {
  DEFAULT_APPROVAL_EVM_CHAIN_ID,
  MAX_APPROVAL_TEXT_BYTES,
  RESERVED_SIGNING_PREFIX,
  approvalText,
  assertValidApprovalText,
  formatApprovalField,
  type ApprovalField,
  type ApprovalTextOptions,
  type TypedApprovalField,
} from "./approval/text.js";

export {
  evmAddress,
  nativeAddress,
} from "./address/convert.js";

export {
  ALGORITHM_ML_DSA_87,
  IQORE_PQC_ABI,
  ML_DSA_87_PUBLIC_KEY_LENGTH,
  ML_DSA_87_SIGNATURE_LENGTH,
  PQC_KEY_STATUS_ADDRESS,
  PQC_VERIFY_ADDRESS,
} from "./precompiles/addresses.js";

export {
  PrecompileInactiveError,
  keyStatus,
  type KeyStatusReader,
  type PqcKeyStatus,
} from "./precompiles/keyStatus.js";
