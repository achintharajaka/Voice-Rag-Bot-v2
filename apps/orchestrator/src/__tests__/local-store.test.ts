import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AuthHttpError, LocalPersistenceStore } from "../storage/local-store.js";

const tempDirs: string[] = [];

async function makeDbPath(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "voicerag-auth-"));
  tempDirs.push(dir);
  return path.join(dir, "local.db");
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("LocalPersistenceStore Auth & Conversation Persistence", () => {
  it("seeds preset superadmin@rag.lk / 12345678 and persists email & password changes across restarts", async () => {
    const dbPath = await makeDbPath();
    const store = new LocalPersistenceStore(dbPath);

    // Wrong password rejected
    expect(() => store.loginWithEmail("superadmin@rag.lk", "wrongpass")).toThrow(AuthHttpError);

    // Preset admin succeeds
    const login = store.loginWithEmail("superadmin@rag.lk", "12345678");
    expect(login.user.email).toBe("superadmin@rag.lk");
    expect(login.user.role).toBe("superadmin");
    expect(store.verifyToken(login.token)?.id).toBe(login.user.id);

    // Change email + password
    const updatedUser = store.updateEmail(login.user.id, {
      newEmail: "admin@custom.lk",
      currentPassword: "12345678",
    });
    expect(updatedUser.email).toBe("admin@custom.lk");

    store.changePassword(login.user.id, {
      currentPassword: "12345678",
      newPassword: "NewPassword!99",
      keepToken: login.token,
    });

    store.close();

    // Reopen fresh instance on same SQLite file: old preset email must NOT be re-seeded!
    const reopened = new LocalPersistenceStore(dbPath);
    try {
      expect(() => reopened.loginWithEmail("superadmin@rag.lk", "12345678")).toThrow(
        AuthHttpError
      );
      expect(() => reopened.loginWithEmail("admin@custom.lk", "12345678")).toThrow(AuthHttpError);
      const ok = reopened.loginWithEmail("admin@custom.lk", "NewPassword!99");
      expect(ok.user.id).toBe(login.user.id);
    } finally {
      reopened.close();
    }
  });

  it("supports Email Signup and Gmail Sign-In cleanly without account takeover", async () => {
    const dbPath = await makeDbPath();
    const store = new LocalPersistenceStore(dbPath);
    try {
      const signedUp = store.signupWithEmail({
        email: "nimal@gmail.com",
        password: "Password123!",
        displayName: "Nimal Perera",
      });
      expect(signedUp.user.authProvider).toBe("local");
      expect(signedUp.user.role).toBe("user");

      // Duplicate signup rejected with 409
      expect(() =>
        store.signupWithEmail({ email: "nimal@gmail.com", password: "AnotherPassword1" })
      ).toThrow(AuthHttpError);

      // Unverified local Gmail login cannot overwrite existing password-based local account
      await expect(
        store.loginWithGmail({ email: "nimal@gmail.com", displayName: "Spoof" })
      ).rejects.toThrow(AuthHttpError);

      // New @gmail.com user signs in cleanly
      const gmailSession = await store.loginWithGmail({
        email: "kavya.user@gmail.com",
        displayName: "Kavya",
      });
      expect(gmailSession.user.authProvider).toBe("gmail");
      expect(store.verifyToken(gmailSession.token)?.email).toBe("kavya.user@gmail.com");
    } finally {
      store.close();
    }
  });

  it("saves conversations & preferences locally and supports clearing all user data", async () => {
    const dbPath = await makeDbPath();
    const store = new LocalPersistenceStore(dbPath);
    try {
      const { user } = store.loginWithEmail("superadmin@rag.lk", "12345678");

      store.saveConversationTurn({
        turnId: "turn-1",
        sessionId: "sess-abc",
        userId: user.id,
        srcLang: "sin_Sinh",
        tgtLang: "tam_Taml",
        sourceText: "මට පපුවේ මහන්සිය තියෙනවා",
        confidence: 0.96,
        targetText: "எனக்கு நெஞ்சு அடைப்பு உள்ளது",
        appliedGlossaries: [],
        appliedKnowledge: [],
        appliedMemories: [],
        timestamp: 1000,
      });

      const sessions = store.listConversationSessions(user.id);
      expect(sessions).toHaveLength(1);
      expect(sessions[0]!.turnCount).toBe(1);

      const savedTurns = store.getConversationTurns(user.id, "sess-abc");
      expect(savedTurns[0]!.targetText).toBe("எனக்கு நெஞ்சு அடைப்பு உள்ளது");

      store.saveUserPreferences(user.id, { domain: "legal", voiceGender: "male" });
      expect(store.getUserPreferences(user.id).domain).toBe("legal");

      // Clear all data removes conversations/turns but keeps login account intact
      const cleared = store.clearAllUserData(user.id);
      expect(cleared.removedSessions).toBe(1);
      expect(cleared.removedTurns).toBe(1);
      expect(store.listConversationSessions(user.id)).toHaveLength(0);
      expect(store.loginWithEmail("superadmin@rag.lk", "12345678").user.id).toBe(user.id);
    } finally {
      store.close();
    }
  });
});
