import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function key() {
  return Buffer.from(env().TOKEN_ENCRYPTION_KEY, "base64");
}

/** Criptografa um segredo (tokens, chaves). Formato: iv.tag.conteudo (base64url). */
export function encrypt(plain: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key(), iv, { authTagLength: AUTH_TAG_LENGTH });
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, data].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Segredo criptografado em formato inválido.");
  }
  const [iv, tag, data] = parts.map((p) => Buffer.from(p, "base64url"));
  // Sem checar o tamanho, uma tag truncada (ex.: 4 bytes) seria aceita e
  // facilitaria forjar o conteúdo por tentativa e erro.
  if (iv.length !== IV_LENGTH || tag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Segredo criptografado com IV ou tag de tamanho inválido.");
  }
  const decipher = createDecipheriv(ALGORITHM, key(), iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
