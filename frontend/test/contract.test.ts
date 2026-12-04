import { describe, expect, it } from "vitest";
import { explainError, contractInterface } from "../src/lib/contract";

describe("explainError", () => {
  it("decodes TaskBounty custom errors into friendly messages", () => {
    const data1 = contractInterface.encodeErrorResult("AlreadySubmitted", [1n, "0x00000000000000000000000000000000000000a1"]);
    expect(explainError({ data: data1 })).toBe("You have already submitted work for this task.");

    const data2 = contractInterface.encodeErrorResult("DeadlineNotReached", [1n]);
    expect(explainError({ data: data2 })).toBe("You can only cancel and refund after the deadline has passed.");

    const data3 = contractInterface.encodeErrorResult("PosterCannotSubmit", []);
    expect(explainError({ data: data3 })).toBe("You cannot submit work to your own task.");
  });

  it("detects a wallet rejection", () => {
    expect(explainError({ code: "ACTION_REJECTED" })).toBe("You rejected the request in your wallet.");
    expect(explainError({ code: 4001 })).toBe("You rejected the request in your wallet.");
  });

  it("falls back to the RPC message", () => {
    expect(explainError({ shortMessage: "network error" })).toBe("network error");
  });
});
