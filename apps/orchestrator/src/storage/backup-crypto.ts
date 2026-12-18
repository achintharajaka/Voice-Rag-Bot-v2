import crypto from "node:crypto";
import type { BackupSecretsPayload, EncryptedSecretsEnvelope } from "@voice-rag/shared";
import { AuthHttpError } from "./local-store.js";

const MIN_PASSPHRASE_LENGTH = 6;

/**
 * Encrypts exported API keys and SIP/PBX passwords using a user-chosen passphrase
 * (scrypt key derivation + AES-256-GCM authenticated encryption) so secrets can move
 * safely across machines inside a single backup file without storing plaintext keys.
 */
export function encryptBackupSecrets(
  payload: BackupSecretsPayload,
  passphrase: string
): EncryptedSecretsEnvelope {
  const cleanPass = passphrase ?? "";
  if (cleanPass.trim().length < MIN_PASSPHRASE_LENGTH) {
    throw new AuthHttpError(
      400,
      "INVALID_BACKUP_PASSPHRASE",
      `Backup passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters to export API keys and passwords.`
    );
  }

  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(cleanPass, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    algorithm: "aes-256-gcm-scrypt",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

/**
 * Decrypts a passphrase-protected backup secrets envelope using scrypt + AES-256-GCM.
 */
export function decryptBackupSecrets(
  envelope: EncryptedSecretsEnvelope,
  passphrase: string
): BackupSecretsPayload {
  if (!passphrase || passphrase.length === 0) {
    throw new AuthHttpError(
      400,
      "BACKUP_PASSPHRASE_REQUIRED",
      "This backup contains encrypted API keys and passwords. Enter the backup passphrase to restore them."
    );
  }
  if (envelope.algorithm !== "aes-256-gcm-scrypt") {
    throw new AuthHttpError(
      400,
      "UNSUPPORTED_BACKUP_ENCRYPTION",
      `Unsupported backup encryption algorithm: ${String(envelope.algorithm)}`
    );
  }

  try {
    const salt = Buffer.from(envelope.salt, "base64");
    const iv = Buffer.from(envelope.iv, "base64");
    const authTag = Buffer.from(envelope.authTag, "base64");
    const ciphertext = Buffer.from(envelope.ciphertext, "base64");

    const key = crypto.scryptSync(passphrase, salt, 32);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString("utf8")) as BackupSecretsPayload;
  } catch {
    throw new AuthHttpError(
      400,
      "INVALID_BACKUP_PASSPHRASE",
      "Incorrect backup passphrase or corrupted encrypted secrets block."
    );
  }
}
