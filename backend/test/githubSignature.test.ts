import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyGitHubSignature } from "../src/modules/github/signature.js";

describe("verifyGitHubSignature", () => {
  it("accepts a valid HMAC SHA-256 signature", () => {
    const secret = "test-webhook-secret-at-least-32-characters";
    const payload = Buffer.from('{"action":"created"}');
    const digest = createHmac("sha256", secret).update(payload).digest("hex");

    expect(verifyGitHubSignature(secret, `sha256=${digest}`, payload)).toBe(
      true,
    );
  });

  it("rejects a changed payload", () => {
    const secret = "test-webhook-secret-at-least-32-characters";
    const payload = Buffer.from('{"action":"created"}');
    const digest = createHmac("sha256", secret)
      .update(Buffer.from('{"action":"deleted"}'))
      .digest("hex");

    expect(verifyGitHubSignature(secret, `sha256=${digest}`, payload)).toBe(
      false,
    );
  });
});
