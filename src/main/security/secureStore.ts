import { app, safeStorage } from "electron";
import { join } from "node:path";
import { FileSecureStore } from "../../desktop-core/main/security/secureStore";

const available = () => safeStorage.isEncryptionAvailable();

export class SecureStore extends FileSecureStore {
  constructor(onDamaged: (name: string) => void = () => {}) {
    super(join(app.getPath("userData"), "secure-v1"), {
      encrypt(plaintext) {
        if (!available()) throw new Error("Связка ключей macOS недоступна");
        return safeStorage.encryptString(plaintext);
      },
      decrypt(ciphertext) {
        return safeStorage.decryptString(ciphertext);
      },
    }, onDamaged);
  }
}
