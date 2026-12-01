import { decodeAuthenticatorExecutions } from "@qorechain/sdk";
import { AgentError, agentErrorFrom } from "./errors.js";
function readVarint(buf, pos) {
    let value = 0;
    let shift = 0;
    for (;;) {
        if (pos >= buf.length || shift > 28)
            throw new AgentError("Malformed transaction result data.", { kind: "chain" });
        const b = buf[pos++];
        value |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0)
            return [value >>> 0, pos];
        shift += 7;
    }
}
function fields(buf) {
    const out = [];
    let pos = 0;
    while (pos < buf.length) {
        const [tag, p1] = readVarint(buf, pos);
        if ((tag & 7) === 0) {
            pos = readVarint(buf, p1)[1];
            continue;
        }
        if ((tag & 7) !== 2)
            throw new AgentError("Malformed transaction result data.", { kind: "chain" });
        const [len, p2] = readVarint(buf, p1);
        if (p2 + len > buf.length)
            throw new AgentError("Malformed transaction result data.", { kind: "chain" });
        out.push({ field: tag >>> 3, bytes: buf.subarray(p2, p2 + len) });
        pos = p2 + len;
    }
    return out;
}
/** Decodes the `msg_responses` of a REST `tx_response.data` (hex `TxMsgData`). */
export function msgResponsesFromData(dataHex) {
    const hex = dataHex.replace(/^0x/i, "");
    if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
        throw new AgentError("Transaction result data is not hex.", { kind: "chain" });
    }
    const buf = Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
    return fields(buf)
        .filter((f) => f.field === 2)
        .map((any) => {
        const parts = fields(any.bytes);
        return {
            typeUrl: new TextDecoder().decode(parts.find((p) => p.field === 1)?.bytes ?? new Uint8Array(0)),
            value: parts.find((p) => p.field === 2)?.bytes ?? new Uint8Array(0),
        };
    });
}
/**
 * Reads the outcome of the agent executions in a delivered transaction. A code-0 transaction whose
 * execution reports `success=false` is a refusal, never a success.
 */
export function parseExecution(tx, messages) {
    const txHash = tx.transactionHash ?? tx.txhash ?? "";
    if (tx.code !== 0) {
        const chainReason = tx.rawLog ?? tx.raw_log ?? "";
        const error = agentErrorFrom({ code: tx.code, codespace: tx.codespace, reason: chainReason });
        return { txHash, success: false, reason: error.message, chainReason, error, executions: [] };
    }
    const msgResponses = tx.msgResponses ?? (tx.data ? msgResponsesFromData(tx.data) : []);
    const executions = decodeAuthenticatorExecutions({ msgResponses: [...msgResponses], events: (tx.events ?? []).map((e) => ({ type: e.type, attributes: [...e.attributes] })) }, messages);
    if (executions.length === 0) {
        throw new AgentError(`Transaction ${txHash} holds no agent execution.`, { kind: "invalid-input" });
    }
    const failed = executions.find((x) => !x.success);
    if (!failed)
        return { txHash, success: true, reason: "", chainReason: "", executions };
    const chainReason = failed.reason || failed.vmError || "execution failed";
    const error = agentErrorFrom({ reason: chainReason });
    return { txHash, success: false, reason: error.message, chainReason, error, executions };
}
/** Fetches a transaction from REST (`/cosmos/tx/v1beta1/txs/{hash}`) and reads its agent executions. */
export async function readExecution(input) {
    const f = input.fetch ?? globalThis.fetch;
    const url = `${input.rest.replace(/\/+$/, "")}/cosmos/tx/v1beta1/txs/${encodeURIComponent(input.txHash)}`;
    const attempts = input.attempts ?? 15;
    for (let i = 0; i < attempts; i++) {
        const res = await f(url);
        if (res.ok) {
            const body = (await res.json());
            if (body.tx_response)
                return parseExecution(body.tx_response, input.messages);
        }
        if (i + 1 < attempts)
            await new Promise((r) => setTimeout(r, input.intervalMs ?? 2000));
    }
    throw new AgentError(`Transaction ${input.txHash} was not found on ${input.rest}.`, { kind: "chain" });
}
//# sourceMappingURL=result.js.map