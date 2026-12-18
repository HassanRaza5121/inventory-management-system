import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const settings = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const hashPattern = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, settings, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `scrypt-v1:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null,
): Promise<boolean> {
  const fields = storedHash?.match(hashPattern);
  // Do equivalent password work for an unknown account.
  const salt = fields ? Buffer.from(fields[1], "hex") : Buffer.alloc(16);
  const actual = await derive(password, salt);
  return fields
    ? timingSafeEqual(actual, Buffer.from(fields[2], "hex"))
    : false;
}
