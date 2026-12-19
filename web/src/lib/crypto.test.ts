import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";

const key = randomBytes(32);

describe("encryptSecret / decryptSecret", () => {
  it("round-trips a value", () => {
    const token = "1//refresh-token-example";
    expect(decryptSecret(encryptSecret(token, key), key)).toBe(token);
  });

  it("uses a fresh IV, so the same plaintext encrypts differently", () => {
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("rejects tampered ciphertext", () => {
    const sealed = Buffer.from(encryptSecret("secret", key), "base64");
    sealed[sealed.length - 1] ^= 0xff;
    expect(() => decryptSecret(sealed.toString("base64"), key)).toThrow();
  });

  it("rejects a different key", () => {
    expect(() => decryptSecret(encryptSecret("secret", key), randomBytes(32))).toThrow();
  });
});
