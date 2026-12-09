import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyGitHubSignature(
  secret: string,
  signatureHeader: string | undefined,
  payload: Buffer,
) {
  if (!signatureHeader?.startsWith("sha256=")) {
    return false;
  }

  const expected = createHmac("sha256", secret).update(payload).digest();
  const received = Buffer.from(signatureHeader.slice("sha256=".length), "hex");

  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
}
