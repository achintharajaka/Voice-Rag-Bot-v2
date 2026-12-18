import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AuthHttpError, LocalPersistenceStore } from "../storage/local-store.js";
import { decryptBackupSecrets, encryptBackupSecrets } from "../storage/backup-crypto.js";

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

  it("enforces login rate limiting, XSS display-name rejection, IDOR ACLs, and encrypted API keys", async () => {
    const dbPath = await makeDbPath();
    const store = new LocalPersistenceStore(dbPath, { authSecret: "unit-test-secret" });
    try {
      // XSS script in display name rejected (#11)
      expect(() =>
        store.signupWithEmail({
          email: "xss@example.com",
          password: "Password123!",
          displayName: "<script>alert(1)</script>",
        })
      ).toThrow(AuthHttpError);

      // Login brute-force rate limit triggers 429 on 6th attempt (#9)
      for (let i = 0; i < 5; i++) {
        expect(() => store.loginWithEmail("superadmin@rag.lk", "badpass", "10.0.0.1")).toThrow(
          AuthHttpError
        );
      }
      try {
        store.loginWithEmail("superadmin@rag.lk", "badpass", "10.0.0.1");
        throw new Error("Expected 429 rate limit");
      } catch (err) {
        expect((err as AuthHttpError).statusCode).toBe(429);
      }

      // Encrypted server-side API key vault masks key in public hints (#3)
      store.saveProviderCredential({
        provider: "gemini",
        apiKey: "AIzaSyTestSecretKey12345678",
        model: "gemini-2.5-flash",
      });
      const hints = store.getPublicProviderHints();
      expect(hints.gemini?.hasKey).toBe(true);
      expect(hints.gemini?.maskedHint).toBe("AIza••••5678");
      expect(JSON.stringify(hints)).not.toContain("AIzaSyTestSecretKey12345678");
      expect(store.getDecryptedProviderKeys().gemini).toBe("AIzaSyTestSecretKey12345678");

      // IDOR ownership check blocks another user from reading/deleting another user's session or memory (#2)
      const alice = store.signupWithEmail({ email: "alice@example.com", password: "Password1!" });
      const bob = store.signupWithEmail({ email: "bob@example.com", password: "Password1!" });
      store.saveConversationTurn({
        turnId: "t-alice",
        sessionId: "sess-alice-1",
        userId: alice.user.id,
        srcLang: "eng_Latn",
        tgtLang: "sin_Sinh",
        sourceText: "Hello",
        confidence: 1,
        targetText: "ආයුබෝවන්",
        appliedGlossaries: [],
        appliedKnowledge: [],
        appliedMemories: [],
        timestamp: Date.now(),
      });
      store.recordMemoryOwner("mem_alice_1", alice.user.id);

      expect(() =>
        store.assertSessionOwnership(bob.user.id, bob.user.role, "sess-alice-1")
      ).toThrow(AuthHttpError);
      expect(() =>
        store.assertMemoryOwnership(bob.user.id, bob.user.role, "mem_alice_1")
      ).toThrow(AuthHttpError);
    } finally {
      store.close();
    }
  });

  it("encrypts SIP password and LiveKit secret with AES-256-GCM in SQLite and persists voice transport config", async () => {
    const dbPath = await makeDbPath();
    const defaults = {
      transport: "livekit" as const,
      livekitUrl: "ws://127.0.0.1:7880",
      livekitApiKey: "devkey",
      livekitApiSecret: "secret",
      sipPort: 5060,
      sipRtpPortRange: "10000-20000",
      pbxSipDomain: "",
      pbxSipUsername: "",
      pbxSipPassword: "",
      pbxFallbackExtension: "100",
      pipecatUrl: "ws://127.0.0.1:8765",
      jambonzWsUrl: "ws://127.0.0.1:3001",
      codecPreference: "opus" as const,
    };

    const store = new LocalPersistenceStore(dbPath, { authSecret: "unit-test-secret" });
    try {
      const saved = store.saveVoiceTransportConfig(
        {
          transport: "jambonz",
          pbxSipDomain: "pbx.hospital.lk",
          pbxSipUsername: "trunk01",
          pbxSipPassword: "SuperSecretSipPassword!99",
          livekitApiSecret: "MyLiveKitSecret1234",
          pbxFallbackExtension: "205",
        },
        defaults
      );
      expect(saved.pub.transport).toBe("jambonz");
      expect(saved.pub.hasPbxPassword).toBe(true);
      expect(saved.pub.hasLivekitSecret).toBe(true);
      expect(JSON.stringify(saved.pub)).not.toContain("SuperSecretSipPassword!99");
      expect(JSON.stringify(saved.pub)).not.toContain("MyLiveKitSecret1234");
    } finally {
      store.close();
    }

    const reopened = new LocalPersistenceStore(dbPath, { authSecret: "unit-test-secret" });
    try {
      const loaded = reopened.getVoiceTransportConfig(defaults);
      expect(loaded.runtime.transport).toBe("jambonz");
      expect(loaded.runtime.pbxSipDomain).toBe("pbx.hospital.lk");
      expect(loaded.runtime.pbxSipPassword).toBe("SuperSecretSipPassword!99");
      expect(loaded.runtime.livekitApiSecret).toBe("MyLiveKitSecret1234");
      expect(loaded.runtime.pbxFallbackExtension).toBe("205");
    } finally {
      reopened.close();
    }
  });

  it("encrypts Supermemory API key with AES-256-GCM and never leaks it in hints or engine config", async () => {
    const dbPath = await makeDbPath();
    const store = new LocalPersistenceStore(dbPath, { authSecret: "unit-test-secret" });
    try {
      store.saveMemoryEngineCredential({
        engine: "supermemory",
        apiKey: "sm_test_secret_api_key_987654",
        namespace: "clinic_ward_2",
      });
      store.saveMemoryEngineConfig({
        engine: "supermemory",
        mode: "external_local",
        externalUrl: "https://api.supermemory.ai",
        namespace: "clinic_ward_2",
        apiKey: "sm_test_secret_api_key_987654",
      });

      const hints = store.getPublicMemoryEngineHints();
      expect(hints.supermemory?.hasKey).toBe(true);
      expect(hints.supermemory?.namespace).toBe("clinic_ward_2");
      expect(JSON.stringify(hints)).not.toContain("sm_test_secret_api_key_987654");

      const memCfg = store.getMemoryEngineConfig();
      expect(memCfg?.engine).toBe("supermemory");
      expect(memCfg?.namespace).toBe("clinic_ward_2");
      expect(JSON.stringify(memCfg)).not.toContain("sm_test_secret_api_key_987654");
    } finally {
      store.close();
    }

    const reopened = new LocalPersistenceStore(dbPath, { authSecret: "unit-test-secret" });
    try {
      expect(reopened.getDecryptedMemoryEngineKeys().supermemory).toBe(
        "sm_test_secret_api_key_987654"
      );

      reopened.saveActiveAiConfig({
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        temperature: 0.1,
      });
    } finally {
      reopened.close();
    }

    const restarted = new LocalPersistenceStore(dbPath, { authSecret: "unit-test-secret" });
    try {
      expect(restarted.getActiveAiConfig()).toEqual({
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        temperature: 0.1,
      });
    } finally {
      restarted.close();
    }
  });

  it("exports settings, conversations, ACLs, and passphrase-encrypted secrets and restores across installations", async () => {
    const srcDb = await makeDbPath();
    const dstDb = await makeDbPath();
    const defaults = {
      transport: "browser_ws" as const,
      livekitUrl: "ws://127.0.0.1:7880",
      livekitApiKey: "devkey",
      livekitApiSecret: "",
      sipPort: 5060,
      sipRtpPortRange: "10000-20000",
      pbxSipDomain: "",
      pbxSipUsername: "",
      pbxSipPassword: "",
      pbxFallbackExtension: "100",
      pipecatUrl: "ws://127.0.0.1:8765",
      jambonzWsUrl: "ws://127.0.0.1:3001",
      codecPreference: "opus" as const,
    };

    const sourceStore = new LocalPersistenceStore(srcDb, { authSecret: "source-secret-A" });
    let exported: ReturnType<LocalPersistenceStore["exportBackupData"]>;
    try {
      const { user: srcAdmin } = sourceStore.loginWithEmail("superadmin@rag.lk", "12345678");
      sourceStore.saveUserPreferences(srcAdmin.id, {
        theme: "dark",
        uiLanguage: "si",
        domain: "medical",
        diagnosticsMinimized: true,
        homeSectionOrder: ["controls", "diagnostics", "transcript", "visualizer"],
      });
      sourceStore.saveProviderCredential({
        provider: "gemini",
        apiKey: "AIzaSyPortableSecretKey7777",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        model: "gemini-3.5-flash-lite",
      });
      sourceStore.saveActiveAiConfig({
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        temperature: 0.1,
      });
      sourceStore.saveMemoryEngineCredential({
        engine: "supermemory",
        apiKey: "sm_portable_secret_999",
        namespace: "ward_7",
      });
      sourceStore.saveMemoryEngineConfig({
        engine: "supermemory",
        mode: "external_local",
        externalUrl: "https://api.supermemory.ai",
        namespace: "ward_7",
      });
      sourceStore.saveVoiceTransportConfig(
        {
          transport: "livekit",
          pbxSipDomain: "sip.clinic.lk",
          pbxSipUsername: "bot01",
          pbxSipPassword: "SipTrunkPassword#88",
        },
        defaults
      );
      sourceStore.saveConversationTurn({
        turnId: "turn-portable-1",
        sessionId: "sess-portable-1",
        userId: srcAdmin.id,
        srcLang: "eng_Latn",
        tgtLang: "sin_Sinh",
        sourceText: "Good morning clinic",
        confidence: 0.99,
        targetText: "සුභ උදෑසනක් සායනය",
        appliedGlossaries: [],
        appliedKnowledge: [],
        appliedMemories: [],
        timestamp: 2000,
      });
      sourceStore.recordMemoryOwner("mem_portable_1", srcAdmin.id);
      sourceStore.updateMemoryOrder(srcAdmin.id, ["mem_portable_1"]);

      exported = sourceStore.exportBackupData({ user: srcAdmin, transportDefaults: defaults });
    } finally {
      sourceStore.close();
    }

    // Passphrase crypto validation
    expect(() =>
      encryptBackupSecrets(exported.secretsPayload!, "123")
    ).toThrow(AuthHttpError);

    const envelope = encryptBackupSecrets(exported.secretsPayload!, "StrongPass!2026");
    expect(envelope.algorithm).toBe("aes-256-gcm-scrypt");
    expect(JSON.stringify(envelope)).not.toContain("AIzaSyPortableSecretKey7777");
    expect(JSON.stringify(envelope)).not.toContain("sm_portable_secret_999");
    expect(JSON.stringify(envelope)).not.toContain("SipTrunkPassword#88");

    expect(() => decryptBackupSecrets(envelope, "")).toThrow(AuthHttpError);
    expect(() => decryptBackupSecrets(envelope, "WrongPassphrase")).toThrow(AuthHttpError);
    const decrypted = decryptBackupSecrets(envelope, "StrongPass!2026");

    // Import into a brand new installation with different vault secret & user UUID
    const destStore = new LocalPersistenceStore(dstDb, { authSecret: "dest-secret-B" });
    try {
      const { user: dstAdmin } = destStore.loginWithEmail("superadmin@rag.lk", "12345678");
      const imported = destStore.importBackupData({
        user: dstAdmin,
        mode: "replace",
        scope: "system",
        restoreSettings: true,
        restoreMemory: true,
        preferences: exported.preferences,
        activeAiConfig: exported.activeAiConfig,
        providerConfigs: exported.providerConfigs,
        memoryEngineConfig: exported.memoryEngineConfig,
        memoryEngineNamespaces: exported.memoryEngineNamespaces,
        voiceTransportConfig: exported.voiceTransportConfig,
        decryptedSecrets: decrypted,
        sessions: exported.sessions,
        turns: exported.turns,
        restoredMemories: [{ memory_id: "mem_portable_1", sort_order: 1 }],
        transportDefaults: defaults,
      });

      expect(imported.preferencesUpdated).toBe(true);
      expect(imported.aiSettingsRestored).toBe(true);
      expect(imported.memoryEngineRestored).toBe(true);
      expect(imported.voiceTransportRestored).toBe(true);
      expect(imported.sessionsRestored).toBe(1);
      expect(imported.turnsRestored).toBe(1);

      expect(destStore.getUserPreferences(dstAdmin.id)).toMatchObject({
        theme: "dark",
        uiLanguage: "si",
        diagnosticsMinimized: true,
        homeSectionOrder: ["controls", "diagnostics", "transcript", "visualizer"],
      });
      expect(destStore.getDecryptedProviderKeys().gemini).toBe("AIzaSyPortableSecretKey7777");
      expect(destStore.getDecryptedMemoryEngineKeys().supermemory).toBe("sm_portable_secret_999");
      expect(destStore.getVoiceTransportConfig(defaults).runtime.pbxSipPassword).toBe(
        "SipTrunkPassword#88"
      );
      expect(destStore.getConversationTurns(dstAdmin.id, "sess-portable-1")).toHaveLength(1);
      expect(destStore.listOwnedMemoryIds(dstAdmin.id)).toEqual(["mem_portable_1"]);
    } finally {
      destStore.close();
    }
  });
});
