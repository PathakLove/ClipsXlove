import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM for values stored in the database (YouTube refresh tokens).
// TOKEN_ENCRYPTION_KEY must be 32 random bytes, base64-encoded. Generate one with:
//   openssl rand -base64 32
// Output format: base64(iv[12] | tag[16] | ciphertext).

function loadKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("TOKEN_ENCRYPTION_KEY is not set.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must decode to 32 bytes.");
  return key;
}

export function encryptSecret(plaintext: string, key: Buffer = loadKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decryptSecret(payload: string, key: Buffer = loadKey()): string {
  const buf = Buffer.from(payload, "base64");
  if (buf.length < 29) throw new Error("Encrypted value is malformed.");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
