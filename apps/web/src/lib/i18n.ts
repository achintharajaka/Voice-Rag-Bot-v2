import type { UiLanguage } from "@voice-rag/shared";

export interface UiCopy {
  langName: string;
  nav: {
    studio: string;
    models: string;
    settings: string;
    memory: string;
    info: string;
    homeHeader: string;
    modelsHeader: string;
    settingsHeader: string;
    memoryHeader: string;
    infoHeader: string;
    accountSettings: string;
    superadminRole: string;
    memberRole: string;
    themeLight: string;
    themeDark: string;
    connected: string;
    reconnecting: string;
  };
  auth: {
    subtitle: string;
    signInTab: string;
    signUpTab: string;
    emailLabel: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    signInBtn: string;
    signingInBtn: string;
    presetAdmin: string;
    fillPreset: string;
    localSecurity: string;
    localSecurityHint: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    password8Plus: string;
    confirmPassword: string;
    createAccountBtn: string;
    creatingAccountBtn: string;
    gmailNotice: string;
    gmailAddress: string;
    displayNameOptional: string;
    continueGmailBtn: string;
    connectingBtn: string;
    backToSignIn: string;
    orDivider: string;
    signInGoogle: string;
    signInGmail: string;
    errPwdShort: string;
    errPwdMatch: string;
  };
  account: {
    title: string;
    systemLangTitle: string;
    systemLangHint: string;
    updateEmailTitle: string;
    emailAddressLabel: string;
    saveEmailBtn: string;
    emailUpdated: string;
    changePasswordTitle: string;
    currentPassword: string;
    newPassword: string;
    updatePasswordBtn: string;
    passwordUpdated: string;
    autoMemoryTitle: string;
    autoMemoryDesc: string;
    autoSaveOn: string;
    autoSaveOff: string;
    dangerZoneTitle: string;
    dangerZoneDesc: string;
    clearAllBtn: string;
    clearingBtn: string;
    clearAllConfirm: string;
    signOutBtn: string;
    signedInAs: string;
  };
  backup: {
    btnLabel: string;
    title: string;
    subtitle: string;
    exportTab: string;
    importTab: string;
    includeSecretsLabel: string;
    includeSecretsHint: string;
    passphraseLabel: string;
    passphrasePlaceholder: string;
    passphraseHint: string;
    exportBtn: string;
    exportingBtn: string;
    exportSuccess: string;
    selectFilePrompt: string;
    invalidFileError: string;
    previewTitle: string;
    encryptedSecretsBadge: string;
    noSecretsBadge: string;
    scopeSystem: string;
    scopeUser: string;
    docsLabel: string;
    memoriesLabel: string;
    sessionsLabel: string;
    glossariesLabel: string;
    restoreModeLabel: string;
    modeReplaceLabel: string;
    modeReplaceHint: string;
    modeMergeLabel: string;
    modeMergeHint: string;
    restoreSettingsCheck: string;
    restoreMemoryCheck: string;
    unlockPassphraseLabel: string;
    unlockPassphrasePlaceholder: string;
    restoreBtn: string;
    restoringBtn: string;
    restoreSuccess: string;
  };
  diagnostics: {
    title: string;
    subtitle: string;
    overallReady: string;
    overallActionNeeded: string;
    overallPartial: string;
    overallChecking: string;
    badgeReady: string;
    badgeWarn: string;
    badgeSetupNeeded: string;
    badgeChecking: string;
    refreshBtn: string;
    setupGuideBtn: string;
    fixInModelsBtn: string;
    fixInMemoryBtn: string;
    showAllBtn: string;
    hideHealthyBtn: string;
    minimizeBtn: string;
    expandBtn: string;
    layoutResetBtn: string;
    layoutMoveUp: string;
    layoutMoveDown: string;
    layoutDragTitle: string;
    layoutSplitBtn: string;
    layoutStackBtn: string;
    sectionLabels: {
      controls: string;
      visualizer: string;
      transcript: string;
    };
    serviceLabels: {
      llm: string;
      whisper: string;
      vad: string;
      nllb: string;
      tts: string;
      memory: string;
      telephony: string;
    };
    messages: {
      checkingHealth: string;
      llmReady: string;
      llmFallback: string;
      whisperAllReady: string;
      whisperPartial: string;
      whisperOffline: string;
      vadOnnx: string;
      vadFallback: string;
      nllbReady: string;
      nllbMissing: string;
      ttsReady: string;
      ttsPartial: string;
      memoryExternalOk: string;
      memoryExternalDown: string;
      memoryLocalOk: string;
      memoryOffline: string;
      transportBrowserOk: string;
      transportConnected: string;
      transportPartial: string;
      transportOffline: string;
    };
  };
  studio: {
    modeConversation: string;
    modeTranslator: string;
    modeConvHint: string;
    modeTransHint: string;
    spokenLang: string;
    replyLang: string;
    sourceLang: string;
    targetLang: string;
    swapLangsTitle: string;
    autoDetectBtn: string;
    lockedBtn: string;
    voiceLabel: string;
    domainLabel: string;
    dialectLabel: string;
    femaleLabel: string;
    maleLabel: string;
    domains: {
      general: string;
      medical: string;
      legal: string;
      civic: string;
    };
    dialects: {
      standard: string;
      jaffna: string;
      upcountry: string;
    };
    startConvBtn: string;
    stopConvBtn: string;
    speakNowBtn: string;
    stopMicBtn: string;
    clearBtn: string;
    ttsOn: string;
    ttsMuted: string;
    echoGuardOn: string;
    fullDuplex: string;
    subsystemsTitle: string;
    composePlaceholderConv: string;
    composePlaceholderTrans: string;
    sendMessageBtn: string;
    sendTextBtn: string;
    emptyConvTitle: string;
    emptyConvDesc: string;
    emptyTransTitle: string;
    emptyTransDesc: string;
    userSpeaker: string;
    botReply: string;
    translationLabel: string;
    speakAction: string;
    saveMemoryAction: string;
    savedAction: string;
    interrupted: string;
    thinking: string;
    refining: string;
    interruptedText: string;
    preparingReply: string;
    refiningTranslation: string;
    switchDirectionTitle: string;
  };
  models: {
    superadminLockNotice: string;
    aiTitle: string;
    aiSubtitle: string;
    providerLabel: string;
    modelLabel: string;
    refreshModels: string;
    baseUrlLabel: string;
    apiKeySavedHint: string;
    apiKeyLabel: string;
    keepSavedKey: string;
    pasteApiKey: string;
    checkModelBtn: string;
    saveActivateBtn: string;
    checking: string;
    savedLocally: string;
    memTitle: string;
    memSubtitle: string;
    memActiveMode: string;
    memLocalMit: string;
    memExternalServer: string;
    memNamespace: string;
    memSupermemoryKey: string;
    memExternalUrl: string;
    memTestBtn: string;
    memTesting: string;
    memSaveBtn: string;
    memNote: string;
    transportTitle: string;
    transportSubtitle: string;
    transportEngineLabel: string;
    codecLabel: string;
    pbxDomainLabel: string;
    pbxUsernameLabel: string;
    pbxPasswordLabel: string;
    pbxFallbackExtLabel: string;
    sipPortLabel: string;
    rtpRangeLabel: string;
    testConnectionBtn: string;
    testingBtn: string;
    saveTransportBtn: string;
    browserWsStayActive: string;
    voicesTitle: string;
    voicesSubtitle: string;
    onnxLoaded: string;
    initializing: string;
    selectedBtn: string;
    useBtn: string;
    testVoiceBtn: string;
    asteriskAriUrl: string;
    asteriskAriUser: string;
    asteriskAriPass: string;
    asteriskAudioSocketPort: string;
    freeswitchEslHost: string;
    freeswitchEslPort: string;
    freeswitchEslPass: string;
    opensipsMiUrl: string;
  };
  memory: {
    title: string;
    subtitle: string;
    docsLabel: string;
    docsUnit: string;
    glossariesLabel: string;
    glossariesUnit: string;
    schemasLabel: string;
    schemasUnit: string;
    userMemoryLabel: string;
    savedTurnsFmt: string;
    clearPersonalBtn: string;
    allEntriesTab: string;
    memoriesTab: string;
    glossariesTab: string;
    addEntryBtn: string;
    hideActionsBtn: string;
    uploadFileBtn: string;
    saveMemBtn: string;
    glossaryTermBtn: string;
    nonAdminNotice: string;
    uploadPrompt: string;
    uploadIndexing: string;
    uploadSending: string;
    uploadSuccess: string;
    uploadFailed: string;
    uploadLimitHint: string;
    dragHint: string;
    noMemoriesMatch: string;
    noEntriesYet: string;
  };
  info: {
    pageTitle: string;
    pageSubtitle: string;
    howItWorksTitle: string;
    howItWorksSteps: string[];
    searchPlaceholder: string;
    categories: {
      all: string;
      ai_speech: string;
      memory: string;
      telephony: string;
      security: string;
    };
    whatIsItTitle: string;
    whyUsedTitle: string;
    howToSetupTitle: string;
    liveStatusLabel: string;
    openInModelsBtn: string;
    openInMemoryBtn: string;
    backToHomeBtn: string;
    focusedBanner: string;
    clearFocusBtn: string;
    noResults: string;
  };
  settings: {
    pageTitle: string;
    pageSubtitle: string;
    tabDownloads: string;
    tabServices: string;
    tabGeneral: string;
    reopenWizardBtn: string;
    openAccountBtn: string;
    freeSpaceLabel: string;
    pauseAllBtn: string;
    resumeAllBtn: string;
    cancelAllBtn: string;
    downloadBtn: string;
    pauseBtn: string;
    resumeBtn: string;
    stopCancelBtn: string;
    deleteBtn: string;
    retryBtn: string;
    startServiceBtn: string;
    stopServiceBtn: string;
    restartServiceBtn: string;
    pullDockerBtn: string;
    stopPullDockerBtn: string;
    removeDockerBtn: string;
    startDockerDesktopBtn: string;
    zeroDockerBanner: string;
    noAdminNotice: string;
  };
  wizard: {
    title: string;
    subtitle: string;
    step1Title: string;
    step2Title: string;
    step3Title: string;
    skipZeroDownloadBtn: string;
    saveAndDownloadBtn: string;
    savingBtn: string;
  };
}

export const I18N: Record<UiLanguage, UiCopy> = {
  en: {
    langName: "English",
    nav: {
      studio: "Home",
      models: "Models",
      settings: "Settings",
      memory: "Memory",
      info: "About & Setup",
      homeHeader: "Voice Studio & System Status",
      modelsHeader: "AI, Memory & Telephony Engines",
      settingsHeader: "Settings, Downloads & Services",
      memoryHeader: "Knowledge Base & Personal Memory",
      infoHeader: "About This System & Setup Guide",
      accountSettings: "User Settings",
      superadminRole: "Superadmin",
      memberRole: "Member",
      themeLight: "Light Theme",
      themeDark: "Dark Theme",
      connected: "Connected",
      reconnecting: "Reconnecting",
    },
    auth: {
      subtitle: "Local-First Trilingual Voice RAG Bot and Knowledge Memory",
      signInTab: "Sign In",
      signUpTab: "Sign Up with Email",
      emailLabel: "Email Address",
      passwordLabel: "Password",
      passwordPlaceholder: "Enter your password",
      signInBtn: "Sign In Now",
      signingInBtn: "Signing in",
      presetAdmin: "Preset Admin",
      fillPreset: "Fill Preset",
      localSecurity: "Local security details",
      localSecurityHint:
        "Default preset password is 12345678. Update your email and password inside User Settings after signing in.",
      fullNameLabel: "Full Name",
      fullNamePlaceholder: "Your display name",
      password8Plus: "Password (8+ chars)",
      confirmPassword: "Confirm Password",
      createAccountBtn: "Create Account",
      creatingAccountBtn: "Creating Account",
      gmailNotice:
        "Local Gmail sign-in mode is active. Set GOOGLE_CLIENT_ID in .env to verify via Google OAuth redirect.",
      gmailAddress: "Gmail Address",
      displayNameOptional: "Display Name (optional)",
      continueGmailBtn: "Continue with Gmail",
      connectingBtn: "Connecting",
      backToSignIn: "Back to Sign In",
      orDivider: "or",
      signInGoogle: "Sign in with Google",
      signInGmail: "Sign in with Gmail",
      errPwdShort: "Password must be at least 8 characters long.",
      errPwdMatch: "Passwords do not match.",
    },
    account: {
      title: "User Settings",
      systemLangTitle: "System Display Language",
      systemLangHint:
        "Switch menus, buttons, service diagnostics, and the About & Setup guide between English, Sinhala, and Tamil.",
      updateEmailTitle: "Update Profile Email",
      emailAddressLabel: "Email Address",
      saveEmailBtn: "Save Email",
      emailUpdated: "Email updated",
      changePasswordTitle: "Change Password",
      currentPassword: "Current Password",
      newPassword: "New Password (8+ characters)",
      updatePasswordBtn: "Update Password",
      passwordUpdated: "Password updated",
      autoMemoryTitle: "Automatic Memory Learning",
      autoMemoryDesc:
        "Saves voice turns into your encrypted personal knowledge base when enabled.",
      autoSaveOn: "Auto-Save On",
      autoSaveOff: "Auto-Save Off",
      dangerZoneTitle: "Danger Zone: Reset Account Data",
      dangerZoneDesc:
        "Permanently clears all saved turns, sessions, personal memories, and user settings.",
      clearAllBtn: "Clear All My Data",
      clearingBtn: "Clearing",
      clearAllConfirm:
        "Clear ALL saved conversations, personal memories, and session logs from this account?",
      signOutBtn: "Sign Out",
      signedInAs: "Signed in via",
    },
    backup: {
      btnLabel: "Backup / Restore",
      title: "Backup & Restore (Memory + Settings)",
      subtitle:
        "Save all knowledge documents, memories, conversations, and settings into one portable file, or restore them anytime.",
      exportTab: "Export Backup",
      importTab: "Import / Restore",
      includeSecretsLabel: "Include encrypted API keys & SIP passwords",
      includeSecretsHint:
        "Encrypts your Gemini, OpenAI, Supermemory API keys and telephony passwords with your passphrase.",
      passphraseLabel: "Backup Passphrase (6+ chars)",
      passphrasePlaceholder: "Enter a passphrase to protect keys",
      passphraseHint: "You will need this passphrase when restoring on another device or fresh setup.",
      exportBtn: "Download Single Backup File",
      exportingBtn: "Creating backup...",
      exportSuccess: "Backup file downloaded",
      selectFilePrompt: "Choose .voicerag-backup.json file to preview and restore",
      invalidFileError: "Selected file is not a valid Voice RAG Bot backup (.voicerag-backup.json).",
      previewTitle: "Backup Preview",
      encryptedSecretsBadge: "Includes Encrypted API Keys",
      noSecretsBadge: "Settings & Memory Only (No Keys)",
      scopeSystem: "Full System Backup",
      scopeUser: "Personal Account Backup",
      docsLabel: "Docs",
      memoriesLabel: "Memories",
      sessionsLabel: "Sessions",
      glossariesLabel: "Glossaries",
      restoreModeLabel: "Restore Mode",
      modeReplaceLabel: "Replace & Restore",
      modeReplaceHint: "Clears current data in scope and restores exact backup state.",
      modeMergeLabel: "Merge with Existing",
      modeMergeHint: "Keeps existing memories and adds or updates items from backup.",
      restoreSettingsCheck: "Restore system & UI settings",
      restoreMemoryCheck: "Restore memory, documents & conversations",
      unlockPassphraseLabel: "Backup Passphrase (to unlock keys)",
      unlockPassphrasePlaceholder: "Enter passphrase used during export",
      restoreBtn: "Restore Selected Backup",
      restoringBtn: "Restoring backup...",
      restoreSuccess: "Memory and settings restored successfully.",
    },
    diagnostics: {
      title: "System Health & Setup Diagnostics",
      subtitle:
        "Shows Ready only when every required engine is genuinely running and verified. Click any warning to read step-by-step setup instructions.",
      overallReady: "All Systems Ready",
      overallActionNeeded: "Action Required",
      overallPartial: "Running with Warnings",
      overallChecking: "Checking Services",
      badgeReady: "Ready",
      badgeWarn: "Warning",
      badgeSetupNeeded: "Setup Needed",
      badgeChecking: "Checking",
      refreshBtn: "Refresh Checks",
      setupGuideBtn: "How to Setup",
      fixInModelsBtn: "Open Models",
      fixInMemoryBtn: "Open Memory",
      showAllBtn: "Show All Services",
      hideHealthyBtn: "Show Only Issues",
      minimizeBtn: "Minimize",
      expandBtn: "Expand",
      layoutResetBtn: "Reset Layout",
      layoutMoveUp: "Move section up",
      layoutMoveDown: "Move section down",
      layoutDragTitle: "Drag section to reorder",
      layoutSplitBtn: "2-Column",
      layoutStackBtn: "Stacked",
      sectionLabels: {
        controls: "Language & Mode Controls",
        visualizer: "Live Microphone & Visualizer",
        transcript: "Session Transcript & Composer",
      },
      serviceLabels: {
        llm: "AI Conversation Brain",
        whisper: "Voice Recognition (Whisper STT)",
        vad: "Voice Activity & Interrupt (Silero VAD)",
        nllb: "Offline Translation Bridge (NLLB-200)",
        tts: "Spoken Voice Synthesis (Piper / MMS)",
        memory: "Memory & RAG Knowledge Engine",
        telephony: "Phone Line / Voice Transport",
      },
      messages: {
        checkingHealth: "Inspecting local engines and API connections...",
        llmReady: "Connected and verified",
        llmFallback: "Not connected properly — running in basic offline phrase fallback.",
        whisperAllReady: "All 3 languages online (Sinhala :8081, Tamil :8082, English :8084).",
        whisperPartial: "Some Whisper language servers are offline.",
        whisperOffline: "Speech recognition servers are offline.",
        vadOnnx: "Silero VAD ONNX neural speech detector active (supports instant interruption).",
        vadFallback: "Using basic volume threshold (Silero VAD model missing or still loading).",
        nllbReady: "NLLB-200 600M multilingual translation model loaded.",
        nllbMissing: "NLLB-200 translation model not loaded (local offline fallback disabled).",
        ttsReady: "Sinhala, Tamil, and English neural voices loaded.",
        ttsPartial: "Some voice synthesizer models are missing or still loading.",
        memoryExternalOk: "Local SQLite + external memory server connected.",
        memoryExternalDown:
          "External cloud/server connection not verified (local SQLite fallback still protects your data).",
        memoryLocalOk: "Free MIT embedded memory engine active with SQLite + hybrid search.",
        memoryOffline: "MCP Memory service unreachable.",
        transportBrowserOk: "Browser Studio WebSocket active (no external phone server needed).",
        transportConnected: "Telephony transport server connected and ready for calls.",
        transportPartial: "Main server online, but SIP bridge or PBX registration needs setup.",
        transportOffline: "Configured telephony/SIP transport server is not reachable.",
      },
    },
    studio: {
      modeConversation: "Two-Person Conversation",
      modeTranslator: "Direct Translator",
      modeConvHint:
        "Speak naturally. Interrupt the AI mid-sentence anytime with Live VAD barge-in.",
      modeTransHint:
        "Accurate instant translation anchored by glossaries, uploaded documents, and memories.",
      spokenLang: "Your Spoken Language",
      replyLang: "Reply Language",
      sourceLang: "Source Language",
      targetLang: "Target Language",
      swapLangsTitle: "Swap Languages",
      autoDetectBtn: "Auto-Detect Spoken Language",
      lockedBtn: "Strict Lock",
      voiceLabel: "Voice Persona",
      domainLabel: "Domain Context",
      dialectLabel: "Tamil Dialect",
      femaleLabel: "Female",
      maleLabel: "Male",
      domains: {
        general: "General",
        medical: "Medical",
        legal: "Legal",
        civic: "Civic",
      },
      dialects: {
        standard: "Standard",
        jaffna: "Jaffna Tamil",
        upcountry: "Upcountry",
      },
      startConvBtn: "Start Conversation",
      stopConvBtn: "Stop Conversation",
      speakNowBtn: "Speak Now",
      stopMicBtn: "Stop Mic",
      clearBtn: "Clear",
      ttsOn: "Voice On",
      ttsMuted: "Voice Muted",
      echoGuardOn: "Echo Guard On",
      fullDuplex: "Full-Duplex",
      subsystemsTitle: "Runtime Subsystems & Quick Meters",
      composePlaceholderConv: "Type or speak in your language — AI answers in reply language",
      composePlaceholderTrans: "Type text to translate accurately",
      sendMessageBtn: "Send Message",
      sendTextBtn: "Send Text",
      emptyConvTitle: "Ready for Sinhala, Tamil & English Voice Conversation",
      emptyConvDesc:
        "Check the Service Diagnostics above first, then click Start Conversation and speak naturally.",
      emptyTransTitle: "Ready for Real-Time Trilingual Translation",
      emptyTransDesc:
        "Press Speak Now, type text above, or upload PDF/Excel files in Memory for RAG answers.",
      userSpeaker: "User",
      botReply: "Bot Reply",
      translationLabel: "Translation",
      speakAction: "Speak",
      saveMemoryAction: "Save Memory",
      savedAction: "Saved",
      interrupted: "Interrupted",
      thinking: "Thinking",
      refining: "Refining",
      interruptedText: "Interrupted by user.",
      preparingReply: "Preparing spoken response",
      refiningTranslation: "Refining translation",
      switchDirectionTitle: "Switch text input direction",
    },
    models: {
      superadminLockNotice:
        "You are signed in as a Member. Changing shared AI, Memory, or SIP settings requires Superadmin privileges.",
      aiTitle: "AI Brain Service & Provider Configuration",
      aiSubtitle:
        "Choose Google Gemini, local Ollama, OpenAI, or any OpenAI-compatible AI model. Verified live before saving.",
      providerLabel: "AI Provider",
      modelLabel: "Model ID",
      refreshModels: "Refresh Models",
      baseUrlLabel: "API Endpoint / Base URL",
      apiKeySavedHint: "Encrypted API Key stored in SQLite vault",
      apiKeyLabel: "API Key",
      keepSavedKey: "Leave blank to keep saved key",
      pasteApiKey: "Paste your API key here",
      checkModelBtn: "Test API & Model",
      saveActivateBtn: "Save & Activate",
      checking: "Verifying...",
      savedLocally: "Encrypted in SQLite",
      memTitle: "Free MIT Memory & RAG Engine",
      memSubtitle:
        "Switch seamlessly between OpenViking, Hindsight, and Supermemory. Local MIT engines work 100% offline.",
      memActiveMode: "Operation Mode",
      memLocalMit: "Free MIT Embedded (Local SQLite)",
      memExternalServer: "External Server / Cloud API",
      memNamespace: "User / Org Namespace",
      memSupermemoryKey: "Supermemory Cloud API Key",
      memExternalUrl: "External Server Base URL",
      memTestBtn: "Test Connection",
      memTesting: "Testing...",
      memSaveBtn: "Save Engine",
      memNote:
        "Even in External mode, your local MIT SQLite engine keeps an automatic encrypted copy as fallback.",
      transportTitle: "Voice Transport & SIP / PBX Telephony",
      transportSubtitle:
        "Connect phone lines using LiveKit SIP, Asterisk, FreeSWITCH, OpenSIPS, Pipecat, Jambonz, or keep Browser Studio.",
      transportEngineLabel: "Voice Transport Engine",
      codecLabel: "Audio Codec",
      pbxDomainLabel: "PBX / SIP Server Domain",
      pbxUsernameLabel: "SIP Trunk Username",
      pbxPasswordLabel: "PBX SIP Password",
      pbxFallbackExtLabel: "Human Transfer Extension",
      sipPortLabel: "SIP Signaling Port",
      rtpRangeLabel: "RTP Media Port Range",
      testConnectionBtn: "Test Connection",
      testingBtn: "Testing...",
      saveTransportBtn: "Save & Activate",
      browserWsStayActive: "Browser WebSocket Studio stays active even when SIP is enabled.",
      voicesTitle: "Trilingual Voice Models & Speech Engines",
      voicesSubtitle: "Offline Piper and MMS ONNX neural voices for Sinhala, Tamil, and English.",
      onnxLoaded: "ONNX Loaded",
      initializing: "Not loaded / Init",
      selectedBtn: "Selected",
      useBtn: "Use",
      testVoiceBtn: "Test",
      asteriskAriUrl: "Asterisk ARI REST URL",
      asteriskAriUser: "ARI Username",
      asteriskAriPass: "ARI Password",
      asteriskAudioSocketPort: "AudioSocket TCP Port",
      freeswitchEslHost: "FreeSWITCH ESL Host",
      freeswitchEslPort: "ESL TCP Port",
      freeswitchEslPass: "ESL Password",
      opensipsMiUrl: "OpenSIPS MI HTTP URL",
    },
    memory: {
      title: "Knowledge Base & Memory Manager",
      subtitle: "Documents, SQL schemas, custom glossaries, and personal conversation memories.",
      docsLabel: "Indexed Documents",
      docsUnit: "docs",
      glossariesLabel: "Terminology Glossaries",
      glossariesUnit: "terms",
      schemasLabel: "SQL & Schema Sources",
      schemasUnit: "local schemas",
      userMemoryLabel: "User Memory",
      savedTurnsFmt: "saved",
      clearPersonalBtn: "Clear Personal Memory",
      allEntriesTab: "All Entries",
      memoriesTab: "Memories",
      glossariesTab: "Glossaries",
      addEntryBtn: "Add Entry",
      hideActionsBtn: "Hide Actions",
      uploadFileBtn: "File or Schema",
      saveMemBtn: "Save Memory",
      glossaryTermBtn: "Glossary Term",
      nonAdminNotice:
        "Shared document uploads and glossary edits require Superadmin access. You can manage your own saved memories below.",
      uploadPrompt:
        "Upload PDF, Excel (.xlsx), CSV, Word (.docx), SQL Schema, JSON, or SQLite DB",
      uploadIndexing: "Extracting text & indexing vector chunks...",
      uploadSending: "Uploading file to server",
      uploadSuccess: "Uploaded & indexed cleanly!",
      uploadFailed: "Upload failed",
      uploadLimitHint: "Validated by file header signature (max 15 MB) before vector indexing.",
      dragHint: "Drag saved memory items by the handle to prioritize recall order.",
      noMemoriesMatch: "No saved user memories match this view yet.",
      noEntriesYet: "No matching documents or memories indexed yet.",
    },
    info: {
      pageTitle: "About This System & Non-Technical Setup Guide",
      pageSubtitle:
        "Simple explanations of every tool inside Voice RAG Bot, why each exists, and exact step-by-step setup guides.",
      howItWorksTitle: "How Voice RAG Bot Works (In 4 Simple Steps)",
      howItWorksSteps: [
        "1. Listen (Silero VAD + Whisper): Your microphone or phone call passes through Silero VAD (detects speech & pauses) into Whisper AI, turning Sinhala, Tamil, or English voice into accurate text.",
        "2. Remember (OpenViking / Hindsight / Supermemory): Before answering, the system searches your uploaded PDFs, Excel files, and personal conversation memories so answers come from your real data.",
        "3. Think & Translate (Gemini / Ollama + NLLB-200): The AI Brain writes an intelligent, friendly reply using your documents. If offline, NLLB-200 translates locally with zero internet.",
        "4. Speak Out (Piper / MMS + Phone SIP): Neural voices speak back naturally in Sinhala, Tamil, or English through your browser or over real phone lines (LiveKit SIP, Asterisk, FreeSWITCH, OpenSIPS).",
      ],
      searchPlaceholder: "Search any tool (e.g. Gemini, OpenSIPS, FreeSWITCH, Asterisk, Supermemory)...",
      categories: {
        all: "All Tools",
        ai_speech: "AI Brain & Speech",
        memory: "Memory & RAG",
        telephony: "Phone Lines & SIP",
        security: "Security & Privacy",
      },
      whatIsItTitle: "What is this tool? (Simple explanation)",
      whyUsedTitle: "Why do we use it here?",
      howToSetupTitle: "Step-by-step setup guide",
      liveStatusLabel: "Current Status",
      openInModelsBtn: "Configure in Models",
      openInMemoryBtn: "Manage in Memory",
      backToHomeBtn: "Back to Home",
      focusedBanner: "Showing setup guide for the selected service from Home:",
      clearFocusBtn: "Show All Guides",
      noResults: "No tools matched your search query.",
    },
    settings: {
      pageTitle: "Settings, Model Downloads & Services",
      pageSubtitle:
        "Download only the voices and models you want, pause or cancel anytime, and control local or optional Docker services without touching a terminal.",
      tabDownloads: "Models & Downloads",
      tabServices: "Services & Optional Docker",
      tabGeneral: "General & Account",
      reopenWizardBtn: "Run Setup Wizard",
      openAccountBtn: "Account & Backup",
      freeSpaceLabel: "Free disk space",
      pauseAllBtn: "Pause All",
      resumeAllBtn: "Resume All",
      cancelAllBtn: "Stop All",
      downloadBtn: "Download",
      pauseBtn: "Pause",
      resumeBtn: "Resume",
      stopCancelBtn: "Stop",
      deleteBtn: "Remove",
      retryBtn: "Retry",
      startServiceBtn: "Start",
      stopServiceBtn: "Stop",
      restartServiceBtn: "Restart",
      pullDockerBtn: "Download Image",
      stopPullDockerBtn: "Stop Download",
      removeDockerBtn: "Remove Container",
      startDockerDesktopBtn: "Start Docker Desktop",
      zeroDockerBanner:
        "Good news: Docker is NOT required! Voice chat, translation, uploaded files, Cloud AI, and Ollama all run natively on your computer. Only use Docker containers below if you want advanced SIP phone lines.",
      noAdminNotice:
        "Only a Superadmin can download, delete, or start/stop system models and services. You can still view status and adjust your personal language & theme below.",
    },
    wizard: {
      title: "Welcome! Choose Your Models & Services",
      subtitle:
        "Voice RAG Bot started cleanly with zero heavy downloads and zero Docker. Pick what you want to use — you can change, pause, or download more anytime in Settings.",
      step1Title: "1. Choose How the AI Thinks (AI Brain)",
      step2Title: "2. Choose Languages & Voice Downloads (Only What You Need)",
      step3Title: "3. Connection Mode (No Docker Needed)",
      skipZeroDownloadBtn: "Start Now Without Downloads (0 MB)",
      saveAndDownloadBtn: "Save Choices & Open Settings",
      savingBtn: "Saving...",
    },
  },

  si: {
    langName: "සිංහල",
    nav: {
      studio: "මුල් පිටුව",
      models: "මොඩල",
      settings: "සැකසුම්",
      memory: "මතකය",
      info: "විස්තර සහ පිහිටුවීම",
      homeHeader: "හඬ මැදිරිය සහ පද්ධති තත්ත්වය",
      modelsHeader: "AI, මතකය සහ දුරකථන එන්ජින්",
      settingsHeader: "සැකසුම්, බාගත කිරීම් සහ සේවා",
      memoryHeader: "දැනුම් ගබඩාව සහ පුද්ගලික මතකය",
      infoHeader: "පද්ධතිය පිළිබඳ විස්තර සහ සැකසුම් මාර්ගෝපදේශය",
      accountSettings: "පරිශීලක සැකසුම්",
      superadminRole: "ප්‍රධාන පරිපාලක",
      memberRole: "සාමාජික",
      themeLight: "ආලෝකමත් තේමාව",
      themeDark: "අඳුරු තේමාව",
      connected: "සම්බන්ධයි",
      reconnecting: "නැවත සම්බන්ධ වෙමින්",
    },
    auth: {
      subtitle: "දේශීය ත්‍රිභාෂා හඬ RAG බොට් සහ දැනුම් මතක පද්ධතිය",
      signInTab: "පිවිසෙන්න",
      signUpTab: "නව ගිණුමක් සාදන්න",
      emailLabel: "විද්‍යුත් තැපෑල (Email)",
      passwordLabel: "මුරපදය",
      passwordPlaceholder: "ඔබේ මුරපදය ඇතුළත් කරන්න",
      signInBtn: "දැන් පිවිසෙන්න",
      signingInBtn: "පිවිසෙමින් පවතී...",
      presetAdmin: "පෙරනිමි පරිපාලක",
      fillPreset: "ස්වයංක්‍රීයව පුරවන්න",
      localSecurity: "දේශීය ආරක්ෂක තොරතුරු",
      localSecurityHint:
        "පෙරනිමි මුරපදය 12345678 වේ. පිවිසුණු පසු 'පරිශීලක සැකසුම්' තුළින් එය වෙනස් කරන්න.",
      fullNameLabel: "සම්පූර්ණ නම",
      fullNamePlaceholder: "ඔබේ නම",
      password8Plus: "මුරපදය (අකුරු 8+)",
      confirmPassword: "මුරපදය තහවුරු කරන්න",
      createAccountBtn: "ගිණුම සාදන්න",
      creatingAccountBtn: "සාදමින් පවතී...",
      gmailNotice:
        "දේශීය Gmail පිවිසුම සක්‍රීයයි. Google OAuth සඳහා .env හි GOOGLE_CLIENT_ID එක් කරන්න.",
      gmailAddress: "Gmail ලිපිනය",
      displayNameOptional: "පෙන්වන නම (අත්‍යවශ්‍ය නොවේ)",
      continueGmailBtn: "Gmail සමඟ ඉදිරියට යන්න",
      connectingBtn: "සම්බන්ධ වෙමින්...",
      backToSignIn: "ආපසු පිවිසුමට",
      orDivider: "හෝ",
      signInGoogle: "Google සමඟ පිවිසෙන්න",
      signInGmail: "Gmail සමඟ පිවිසෙන්න",
      errPwdShort: "මුරපදය අවම වශයෙන් අකුරු 8ක් විය යුතුය.",
      errPwdMatch: "මුරපද දෙක නොගැලපේ.",
    },
    account: {
      title: "පරිශීලක සැකසුම්",
      systemLangTitle: "පද්ධතියේ භාෂාව (System Language)",
      systemLangHint:
        "සියලුම මෙනු, බොත්තම්, සේවා පරීක්ෂා සහ විස්තර මාර්ගෝපදේශය English, සිංහල හෝ தமிழ் බසට මාරු කරන්න.",
      updateEmailTitle: "විද්‍යුත් තැපෑල යාවත්කාලීන කරන්න",
      emailAddressLabel: "විද්‍යුත් තැපැල් ලිපිනය",
      saveEmailBtn: "සුරකින්න",
      emailUpdated: "ඊමේල් ලිපිනය යාවත්කාලීන විය",
      changePasswordTitle: "මුරපදය වෙනස් කරන්න",
      currentPassword: "වත්මන් මුරපදය",
      newPassword: "නව මුරපදය (අකුරු 8+)",
      updatePasswordBtn: "මුරපදය යාවත්කාලීන කරන්න",
      passwordUpdated: "මුරපදය වෙනස් විය",
      autoMemoryTitle: "ස්වයංක්‍රීය මතකය ඉගෙනීම",
      autoMemoryDesc: "සක්‍රීය විට හඬ සංවාද ඔබේ ආරක්ෂිත පුද්ගලික මතකයේ සුරැකේ.",
      autoSaveOn: "ස්වයං-සුරැකීම සක්‍රීයයි",
      autoSaveOff: "ස්වයං-සුරැකීම අක්‍රීයයි",
      dangerZoneTitle: "අවදානම් කලාපය: ගිණුම් දත්ත මකන්න",
      dangerZoneDesc: "සියලුම සංවාද, සැසි, පුද්ගලික මතක සහ සැකසුම් ස්ථිරවම මකා දමයි.",
      clearAllBtn: "මගේ සියලු දත්ත මකන්න",
      clearingBtn: "මකමින් පවතී...",
      clearAllConfirm:
        "ඔබේ සියලුම සංවාද, මතකයන් සහ සැකසුම් ස්ථිරවම මකා දැමීමට විශ්වාසද?",
      signOutBtn: "ඉවත් වන්න (Sign Out)",
      signedInAs: "පිවිස ඇති ක්‍රමය:",
    },
    backup: {
      btnLabel: "උපස්ථ / ප්‍රතිසාධනය",
      title: "සම්පූර්ණ මතකය සහ සැකසුම් Export / Import",
      subtitle:
        "සියලුම දැනුම් ලේඛන, මතකයන්, සංවාද සහ සැකසුම් තනි ගොනුවකට (backup) සුරැකීම හෝ නැවත ප්‍රතිසාධනය (restore) කිරීම.",
      exportTab: "Export (ගොනුවට ගන්න)",
      importTab: "Import / Restore (නැවත දමන්න)",
      includeSecretsLabel: "රහස්‍ය API යතුරු සහ SIP මුරපද ඇතුළත් කරන්න (සංකේතනය කළ)",
      includeSecretsHint:
        "Gemini, OpenAI, Supermemory API යතුරු සහ SIP මුරපද ඔබේ මුරපදයකින් ආරක්ෂිතව සංකේතනය කරයි.",
      passphraseLabel: "ආරක්ෂක මුරපදය (Passphrase - අකුරු 6+)",
      passphrasePlaceholder: "API යතුරු ආරක්ෂා කිරීමට මුරපදයක් ලියන්න",
      passphraseHint: "වෙනත් පරිගණකයකට ප්‍රතිසාධනය කරන විට මෙම මුරපදය අවශ්‍ය වේ.",
      exportBtn: "තනි Backup ගොනුව බාගන්න (.json)",
      exportingBtn: "ගොනුව සාදමින් පවතී...",
      exportSuccess: "Backup ගොනුව බාගත විය",
      selectFilePrompt: "ප්‍රතිසාධනය කිරීමට .voicerag-backup.json ගොනුව තෝරන්න",
      invalidFileError: "තෝරාගත් ගොනුව වලංගු Voice RAG Bot backup ගොනුවක් නොවේ.",
      previewTitle: "Backup ගොනු පෙරදසුන",
      encryptedSecretsBadge: "ආරක්ෂිත API යතුරු ඇතුළත්ය",
      noSecretsBadge: "සැකසුම් සහ මතකය පමණි (API යතුරු නැත)",
      scopeSystem: "සම්පූර්ණ පද්ධති Backup",
      scopeUser: "පුද්ගලික ගිණුම් Backup",
      docsLabel: "ලේඛන",
      memoriesLabel: "මතකයන්",
      sessionsLabel: "සැසි",
      glossariesLabel: "පදමාලා",
      restoreModeLabel: "ප්‍රතිසාධන ක්‍රමය (Restore Mode)",
      modeReplaceLabel: "සම්පූර්ණයෙන් Replace කරන්න",
      modeReplaceHint: "පවතින දත්ත මකා backup ගොනුවේ ඇති ආකාරයටම සකසයි.",
      modeMergeLabel: "පවතින දත්ත සමඟ Merge කරන්න",
      modeMergeHint: "දැනට ඇති මතකයන් තබාගෙන backup දත්ත අලුතින් එක් කරයි.",
      restoreSettingsCheck: "පද්ධති සහ UI සැකසුම් ප්‍රතිසාධනය කරන්න",
      restoreMemoryCheck: "මතකය, ලේඛන සහ සංවාද ප්‍රතිසාධනය කරන්න",
      unlockPassphraseLabel: "Backup මුරපදය (API යතුරු විවෘත කිරීමට)",
      unlockPassphrasePlaceholder: "Export කිරීමේදී භාවිතා කළ මුරපදය",
      restoreBtn: "දැන් Restore කරන්න",
      restoringBtn: "ප්‍රතිසාධනය වෙමින් පවතී...",
      restoreSuccess: "මතකය සහ සැකසුම් සාර්ථකව ප්‍රතිසාධනය විය.",
    },
    diagnostics: {
      title: "සජීවී පද්ධති සෞඛ්‍ය සහ සැකසුම් පරීක්ෂාව",
      subtitle:
        "සියලුම අදාළ මෘදුකාංග නිවැරදිව වැඩ කරන්නේ නම් පමණක් 'සූදානම් (Ready)' ලෙස පෙන්වයි. ගැටලුවක් ඇත්නම් 'සකසන ආකාරය' ක්ලික් කරන්න.",
      overallReady: "සියලුම සේවා සූදානම්",
      overallActionNeeded: "සැකසීම් අවශ්‍යයි",
      overallPartial: "අවවාද සමඟ ක්‍රියාත්මකයි",
      overallChecking: "සේවා පරීක්ෂා කරමින් පවතී",
      badgeReady: "සූදානම්",
      badgeWarn: "අවවාදයයි",
      badgeSetupNeeded: "සැකසීම අවශ්‍යයි",
      badgeChecking: "පරීක්ෂා කරමින්",
      refreshBtn: "නැවත පරීක්ෂා කරන්න",
      setupGuideBtn: "සකසන ආකාරය",
      fixInModelsBtn: "Models වෙත යන්න",
      fixInMemoryBtn: "Memory වෙත යන්න",
      showAllBtn: "සියලු සේවා පෙන්වන්න",
      hideHealthyBtn: "ගැටලු පමණක් පෙන්වන්න",
      minimizeBtn: "හකුලන්න",
      expandBtn: "දිගහරින්න",
      layoutResetBtn: "පෙරනිමි පිළිවෙල",
      layoutMoveUp: "ඉහළට ගෙන යන්න",
      layoutMoveDown: "පහළට ගෙන යන්න",
      layoutDragTitle: "පිළිවෙල වෙනස් කිරීමට අදින්න",
      layoutSplitBtn: "තීරු 2",
      layoutStackBtn: "තනි තීරුව",
      sectionLabels: {
        controls: "භාෂා සහ මාදිලි පාලක",
        visualizer: "මයික්‍රොෆෝනය සහ හඬ තරංග",
        transcript: "සංවාද පිටපත සහ ටයිප් කොටුව",
      },
      serviceLabels: {
        llm: "AI බුද්ධි මොළය (LLM)",
        whisper: "හඬ හඳුනාගැනීම (Whisper STT)",
        vad: "කථන හඳුනාගැනීම සහ බාධා කිරීම (Silero VAD)",
        nllb: "අන්තර්ජාල රහිත පරිවර්තනය (NLLB-200)",
        tts: "හඬ පිටකිරීම (Piper / MMS කථනය)",
        memory: "මතකය සහ දැනුම් ගබඩාව (RAG)",
        telephony: "දුරකථන සම්බන්ධතාවය (SIP / Voice)",
      },
      messages: {
        checkingHealth: "දේශීය සේවා සහ API සම්බන්ධතා පරීක්ෂා කරමින් පවතී...",
        llmReady: "නිවැරදිව සම්බන්ධ වී තහවුරු කර ඇත.",
        llmFallback:
          "AI සම්බන්ධතාවය නිවැරදිව සකසා නැත — දැනට සාමාන්‍ය වාක්‍ය පරිවර්තනයෙන් පමණක් වැඩ කරයි.",
        whisperAllReady: "භාෂා 3ම ක්‍රියාත්මකයි (සිංහල :8081, දෙමළ :8082, ඉංග්‍රීසි :8084).",
        whisperPartial: "සමහර භාෂාවල Whisper සේවාදායක ක්‍රියාත්මක වී නොමැත.",
        whisperOffline: "Whisper හඬ හඳුනාගැනීමේ සේවාදායක ක්‍රියාත්මක නැත.",
        vadOnnx: "Silero VAD සක්‍රීයයි (ඔබ කතා කරන විට AI බොට්ට වහාම නතර විය හැක).",
        vadFallback: "සාමාන්‍ය ශබ්ද මට්ටම භාවිතා වේ (Silero VAD ONNX පූරණය වී නොමැත).",
        nllbReady: "NLLB-200 භාෂා පරිවර්තන මොඩලය සූදානම්.",
        nllbMissing: "NLLB-200 මොඩලය හමු නොවීය (අන්තර්ජාල රහිත පරිවර්තනය අක්‍රීයයි).",
        ttsReady: "සිංහල, දෙමළ සහ ඉංග්‍රීසි ස්වභාවික හඬවල් සූදානම්.",
        ttsPartial: "සමහර කථන හඬ ගොනු හමු නොවීය හෝ පූරණය වෙමින් පවතී.",
        memoryExternalOk: "දේශීය SQLite සහ බාහිර Memory සේවාදායකය සම්බන්ධයි.",
        memoryExternalDown:
          "බාහිර Cloud/Server සම්බන්ධතාවය තහවුරු නොවීය (නමුත් දේශීය SQLite දත්ත සුරකී).",
        memoryLocalOk: "නොමිලේ MIT දේශීය මතක එන්ජිම (SQLite) නිවැරදිව ක්‍රියාත්මකයි.",
        memoryOffline: "MCP මතක සේවාවට සම්බන්ධ විය නොහැක.",
        transportBrowserOk: "බ්‍රවුසර් WebSocket මැදිරිය සක්‍රීයයි (බාහිර දුරකථන සේවා අවශ්‍ය නැත).",
        transportConnected: "දුරකථන / SIP සේවාදායකය සම්බන්ධ වී ඇමතුම් සඳහා සූදානම්.",
        transportPartial: "ප්‍රධාන සේවාව සක්‍රීයයි, නමුත් SIP Bridge හෝ PBX සැකසීම සම්පූර්ණ නැත.",
        transportOffline: "තෝරාගත් දුරකථන/SIP සේවාදායකයට සම්බන්ධ විය නොහැක.",
      },
    },
    studio: {
      modeConversation: "දෙදෙනෙකුගේ සංවාදය",
      modeTranslator: "සෘජු පරිවර්තකය",
      modeConvHint: "ස්වභාවිකව කතා කරන්න. AI කතා කරන අතරතුර පවා ඔබට බාධා කර කතා කළ හැක.",
      modeTransHint: "ඔබේ ලේඛන, වචන මාලා සහ මතකයන් ඇසුරින් නිවැරදි පරිවර්තනය ලබා දේ.",
      spokenLang: "ඔබ කතා කරන භාෂාව",
      replyLang: "පිළිතුරු භාෂාව",
      sourceLang: "මුල් භාෂාව",
      targetLang: "පරිවර්තන භාෂාව",
      swapLangsTitle: "භාෂා මාරු කරන්න",
      autoDetectBtn: "භාෂාව ස්වයංක්‍රීයව හඳුනාගන්න",
      lockedBtn: "තදින් අගුළු දමා ඇත",
      voiceLabel: "කථන හඬ",
      domainLabel: "ක්ෂේත්‍රය (Domain)",
      dialectLabel: "දෙමළ උපභාෂාව",
      femaleLabel: "කාන්තා හඬ",
      maleLabel: "පිරිමි හඬ",
      domains: {
        general: "සාමාන්‍ය",
        medical: "වෛද්‍ය",
        legal: "නීතිමය",
        civic: "රාජ්‍ය සේවා",
      },
      dialects: {
        standard: "සම්මත",
        jaffna: "යාපනය දෙමළ",
        upcountry: "කඳුරට දෙමළ",
      },
      startConvBtn: "සංවාදය අරඹන්න",
      stopConvBtn: "සංවාදය නවතන්න",
      speakNowBtn: "දැන් කතා කරන්න",
      stopMicBtn: "මයික්‍රොෆෝනය නවතන්න",
      clearBtn: "මකන්න",
      ttsOn: "හඬ සක්‍රීයයි",
      ttsMuted: "හඬ නිහඬයි",
      echoGuardOn: "දෝංකාර ආරක්ෂාව",
      fullDuplex: "පූර්ණ ද්වි-මාර්ග",
      subsystemsTitle: "පද්ධති උපාංග සහ මිනුම්",
      composePlaceholderConv: "ඔබේ භාෂාවෙන් ටයිප් කරන්න හෝ කතා කරන්න — AI පිළිතුරු දෙයි",
      composePlaceholderTrans: "පරිවර්තනය කිරීමට මෙහි ටයිප් කරන්න",
      sendMessageBtn: "පණිවිඩය යවන්න",
      sendTextBtn: "පරිවර්තනය කරන්න",
      emptyConvTitle: "සිංහල, දෙමළ සහ ඉංග්‍රීසි හඬ සංවාදයට සූදානම්",
      emptyConvDesc:
        "ඉහත පද්ධති පරීක්ෂාව බලන්න, ඉන්පසු 'සංවාදය අරඹන්න' ඔබා ස්වභාවිකව කතා කරන්න.",
      emptyTransTitle: "සජීවී ත්‍රිභාෂා පරිවර්තනයට සූදානම්",
      emptyTransDesc:
        "'දැන් කතා කරන්න' ඔබන්න, ටයිප් කරන්න, හෝ Memory හි PDF/Excel ගොනු උඩුගත කරන්න.",
      userSpeaker: "පරිශීලක",
      botReply: "බොට් පිළිතුර",
      translationLabel: "පරිවර්තනය",
      speakAction: "අසන්න",
      saveMemoryAction: "මතකයේ සුරකින්න",
      savedAction: "සුරැකුණි",
      interrupted: "බාධා කෙරුණි",
      thinking: "සිතමින්",
      refining: "සකසමින්",
      interruptedText: "පරිශීලකයා විසින් නතර කෙරුණි.",
      preparingReply: "හඬ පිළිතුර සූදානම් වෙමින් පවතී",
      refiningTranslation: "පරිවර්තනය සකසමින් පවතී",
      switchDirectionTitle: "ටයිප් කරන භාෂා දිශාව මාරු කරන්න",
    },
    models: {
      superadminLockNotice:
        "ඔබ සාමාජිකයෙකු ලෙස පිවිස ඇත. AI, මතකය සහ SIP සැකසුම් වෙනස් කිරීමට ප්‍රධාන පරිපාලක (Superadmin) අවසරය අවශ්‍යයි.",
      aiTitle: "AI බුද්ධි සේවාව සහ මොඩල සැකසුම්",
      aiSubtitle:
        "Google Gemini, Ollama, හෝ වෙනත් AI සේවා තෝරන්න. සුරැකීමට පෙර සජීවීව පරීක්ෂා කෙරේ.",
      providerLabel: "AI සේවා සපයන්නා",
      modelLabel: "මොඩලයේ නම (Model ID)",
      refreshModels: "ලැයිස්තුව අලුත් කරන්න",
      baseUrlLabel: "API ලිපිනය (Base URL)",
      apiKeySavedHint: "SQLite තුළ රහසිගතව (AES-256) සුරැකි API යතුර ඇත",
      apiKeyLabel: "API යතුර (API Key)",
      keepSavedKey: "සුරැකි යතුර තබා ගැනීමට හිස්ව තබන්න",
      pasteApiKey: "ඔබේ API යතුර මෙහි අලවන්න",
      checkModelBtn: "API සහ මොඩලය පරීක්ෂා කරන්න",
      saveActivateBtn: "සුරකින්න සහ සක්‍රීය කරන්න",
      checking: "පරීක්ෂා කරමින්...",
      savedLocally: "SQLite හි සුරැකුණි",
      memTitle: "නොමිලේ MIT මතක සහ RAG එන්ජිම",
      memSubtitle:
        "OpenViking, Hindsight සහ Supermemory අතර මාරු වන්න. දේශීය එන්ජිම අන්තර්ජාලය නැතිවද වැඩ කරයි.",
      memActiveMode: "ක්‍රියාකාරී ක්‍රමය",
      memLocalMit: "දේශීය MIT (SQLite)",
      memExternalServer: "බාහිර සේවාදායකය / Cloud API",
      memNamespace: "නාම අවකාශය (Namespace)",
      memSupermemoryKey: "Supermemory Cloud API යතුර",
      memExternalUrl: "බාහිර සේවාදායක ලිපිනය (URL)",
      memTestBtn: "සම්බන්ධතාව පරීක්ෂා කරන්න",
      memTesting: "පරීක්ෂා කරමින්...",
      memSaveBtn: "එන්ජිම සුරකින්න",
      memNote:
        "බාහිර සේවාවක් භාවිත කළත්, දේශීය SQLite පිටපතක් ආරක්ෂාව සඳහා නිතරම තබා ගනී.",
      transportTitle: "හඬ ප්‍රවාහනය සහ දුරකථන (SIP / PBX)",
      transportSubtitle:
        "LiveKit SIP, Asterisk, FreeSWITCH, OpenSIPS, Pipecat හෝ Jambonz හරහා සැබෑ දුරකථන ඇමතුම් සම්බන්ධ කරන්න.",
      transportEngineLabel: "ප්‍රවාහන එන්ජිම",
      codecLabel: "හඬ කෝඩෙක් (Codec)",
      pbxDomainLabel: "PBX / SIP සේවාදායක ලිපිනය",
      pbxUsernameLabel: "SIP පරිශීලක නම",
      pbxPasswordLabel: "PBX SIP මුරපදය",
      pbxFallbackExtLabel: "මිනිස් සහායක දිගුව (Extension)",
      sipPortLabel: "SIP Port අංකය",
      rtpRangeLabel: "RTP හඬ Port පරාසය",
      testConnectionBtn: "සම්බන්ධතාව පරීක්ෂා කරන්න",
      testingBtn: "පරීක්ෂා කරමින්...",
      saveTransportBtn: "සුරකින්න සහ සක්‍රීය කරන්න",
      browserWsStayActive: "SIP සක්‍රීය කළත් වෙබ් මැදිරිය දිගටම වැඩ කරයි.",
      voicesTitle: "ත්‍රිභාෂා කථන හඬවල්",
      voicesSubtitle: "සිංහල, දෙමළ සහ ඉංග්‍රීසි සඳහා අන්තර්ජාල රහිත Piper / MMS ONNX හඬවල්.",
      onnxLoaded: "ONNX සූදානම්",
      initializing: "සූදානම් නැත / පූරණය වෙමින්",
      selectedBtn: "තෝරාගත්තා",
      useBtn: "භාවිතා කරන්න",
      testVoiceBtn: "අසන්න",
      asteriskAriUrl: "Asterisk ARI REST ලිපිනය",
      asteriskAriUser: "ARI පරිශීලක නම",
      asteriskAriPass: "ARI මුරපදය",
      asteriskAudioSocketPort: "AudioSocket TCP Port",
      freeswitchEslHost: "FreeSWITCH ESL Host",
      freeswitchEslPort: "ESL TCP Port",
      freeswitchEslPass: "ESL මුරපදය",
      opensipsMiUrl: "OpenSIPS MI HTTP ලිපිනය",
    },
    memory: {
      title: "දැනුම් ගබඩාව සහ මතක කළමනාකරු",
      subtitle: "ලේඛන, SQL වගු, වචන මාලා සහ පුද්ගලික සංවාද මතකයන්.",
      docsLabel: "ලියාපදිංචි ලේඛන",
      docsUnit: "ලේඛන",
      glossariesLabel: "විශේෂ වචන මාලා",
      glossariesUnit: "වචන",
      schemasLabel: "SQL සහ දත්ත වගු",
      schemasUnit: "ගොනු",
      userMemoryLabel: "පරිශීලක මතකය",
      savedTurnsFmt: "සුරැකි",
      clearPersonalBtn: "පුද්ගලික මතකය මකන්න",
      allEntriesTab: "සියලු ඇතුළත් කිරීම්",
      memoriesTab: "මතකයන්",
      glossariesTab: "වචන මාලා",
      addEntryBtn: "අලුතින් එක් කරන්න",
      hideActionsBtn: "සඟවන්න",
      uploadFileBtn: "ගොනු / Schema",
      saveMemBtn: "මතකය සුරකින්න",
      glossaryTermBtn: "වචන මාලා පදය",
      nonAdminNotice:
        "පොදු ගොනු උඩුගත කිරීමට ප්‍රධාන පරිපාලක බලය අවශ්‍යයි. ඔබේ පුද්ගලික මතකයන් පහතින් කළමනාකරණය කළ හැක.",
      uploadPrompt:
        "PDF, Excel (.xlsx), CSV, Word (.docx), SQL Schema, JSON හෝ SQLite DB ගොනු තෝරන්න",
      uploadIndexing: "පෙළ කියවා මතක දත්ත ගබඩාවට එක් කරමින්...",
      uploadSending: "ගොනුව උඩුගත වෙමින් පවතී",
      uploadSuccess: "සාර්ථකව උඩුගත කර මතකයට එක් විය!",
      uploadFailed: "උඩුගත කිරීම අසාර්ථකයි",
      uploadLimitHint: "උපරිම 15 MB දක්වා ගොනු ආරක්ෂිතව පරීක්ෂා කර එක් කෙරේ.",
      dragHint: "ප්‍රමුඛතාව වෙනස් කිරීමට මතක අයිතම ඉහළ-පහළ අදින්න.",
      noMemoriesMatch: "මෙම සෙවුමට ගැලපෙන මතකයන් තවම නැත.",
      noEntriesYet: "තවමත් ලේඛන හෝ මතකයන් කිසිවක් නැත.",
    },
    info: {
      pageTitle: "පද්ධතිය පිළිබඳ විස්තර සහ සරල සැකසුම් මාර්ගෝපදේශය",
      pageSubtitle:
        "තාක්ෂණික දැනුමක් නැති අයෙකුට පවා තේරෙන පරිදි Voice RAG Bot හි සෑම කොටසක්ම සහ එය සකසන ආකාරය මෙහි ඇත.",
      howItWorksTitle: "මුළු පද්ධතියම වැඩ කරන ආකාරය (සරල පියවර 4කින්)",
      howItWorksSteps: [
        "1. ඇහුම්කන් දීම (Silero VAD + Whisper): ඔබේ කටහඬ හෝ දුරකථන ඇමතුම මුලින්ම Silero VAD හරහා ගොස් නිහඬ තැන් ඉවත් කර, Whisper AI මගින් සිංහල, දෙමළ හෝ ඉංග්‍රීසි අකුරු බවට පත් කරයි.",
        "2. මතකය සෙවීම (OpenViking / Hindsight / Supermemory): පිළිතුරු දීමට පෙර ඔබ උඩුගත කළ PDF/Excel ගොනු සහ පැරණි සංවාද මතකයන් සොයා බලා නිවැරදි තොරතුරු ලබා ගනී.",
        "3. සිතීම සහ පරිවර්තනය (Gemini / Ollama + NLLB-200): AI මොළය ඔබේ ලේඛන ඇසුරෙන් බුද්ධිමත් පිළිතුරක් සකසයි. අන්තර්ජාලය නැති විට NLLB-200 ස්වයංක්‍රීයව පරිවර්තනය කරයි.",
        "4. කතා කිරීම (Piper / MMS + දුරකථන SIP): ස්වභාවික හඬින් පරිගණකයෙන් හෝ සැබෑ දුරකථන ඇමතුම් (LiveKit SIP, Asterisk, FreeSWITCH, OpenSIPS) හරහා පිළිතුරු කියයි.",
      ],
      searchPlaceholder: "මෙවලමක් සොයන්න (උදා: Gemini, OpenSIPS, Asterisk, Whisper)...",
      categories: {
        all: "සියලු මෙවලම්",
        ai_speech: "AI බුද්ධිය සහ කථනය",
        memory: "මතකය සහ දැනුම",
        telephony: "දුරකථන සහ SIP",
        security: "ආරක්ෂාව",
      },
      whatIsItTitle: "මෙය කුමක්ද? (සරල හැඳින්වීම)",
      whyUsedTitle: "මෙම පද්ධතියේ මෙය භාවිතා කරන්නේ ඇයි?",
      howToSetupTitle: "පියවරෙන් පියවර සකසන ආකාරය",
      liveStatusLabel: "වත්මන් තත්ත්වය",
      openInModelsBtn: "Models තුළ සකසන්න",
      openInMemoryBtn: "Memory වෙත යන්න",
      backToHomeBtn: "මුල් පිටුවට යන්න",
      focusedBanner: "මුල් පිටුවේ පරීක්ෂාවෙන් තෝරාගත් සේවාව සකසන ආකාරය පහතින්:",
      clearFocusBtn: "සියලු මාර්ගෝපදේශ පෙන්වන්න",
      noResults: "ඔබ සෙවූ වචනයට ගැලපෙන මෙවලමක් හමු නොවීය.",
    },
    settings: {
      pageTitle: "සැකසුම්, මොඩල බාගත කිරීම් සහ සේවා",
      pageSubtitle:
        "ඔබට අවශ්‍ය හඬ සහ මොඩල පමණක් බාගත කරන්න. ඕනෑම වේලාවක Pause, Resume හෝ නතර කළ හැක.",
      tabDownloads: "මොඩල සහ බාගත කිරීම්",
      tabServices: "සේවා සහ Docker (අත්‍යවශ්‍ය නොවේ)",
      tabGeneral: "සාමාන්‍ය සහ ගිණුම",
      reopenWizardBtn: "ආරම්භක සැකසුම් විවෘත කරන්න",
      openAccountBtn: "ගිණුම සහ Backup",
      freeSpaceLabel: "ඉතිරි ඉඩ ප්‍රමාණය",
      pauseAllBtn: "සියල්ල විරාම ගන්වන්න",
      resumeAllBtn: "සියල්ල නැවත අරඹන්න",
      cancelAllBtn: "සියල්ල නවතන්න",
      downloadBtn: "බාගන්න",
      pauseBtn: "විරාමය (Pause)",
      resumeBtn: "දිගටම කරන්න",
      stopCancelBtn: "නවතන්න",
      deleteBtn: "ඉවත් කරන්න",
      retryBtn: "නැවත උත්සාහ කරන්න",
      startServiceBtn: "අරඹන්න",
      stopServiceBtn: "නවතන්න",
      restartServiceBtn: "නැවත අරඹන්න",
      pullDockerBtn: "රූපය බාගන්න",
      stopPullDockerBtn: "බාගැනීම නවතන්න",
      removeDockerBtn: "ඉවත් කරන්න",
      startDockerDesktopBtn: "Docker Desktop අරඹන්න",
      zeroDockerBanner:
        "ශුභ ආරංචියක්: සාමාන්‍ය භාවිතයට Docker අවශ්‍ය නොවේ! හඬ සංවාද, ගොනු සෙවීම, Cloud AI සහ Ollama කෙලින්ම ක්‍රියාත්මක වේ.",
      noAdminNotice:
        "මොඩල බාගැනීම හෝ සේවා පාලනය කිරීමට Superadmin අවසරය අවශ්‍ය වේ.",
    },
    wizard: {
      title: "සාදරයෙන් පිළිගනිමු! ඔබට අවශ්‍ය මොඩල සහ සේවා තෝරන්න",
      subtitle:
        "පද්ධතිය බර මොඩල හෝ Docker නොමැතිව සරලව ආරම්භ වී ඇත. ඔබ කැමති සේවා පමණක් පහතින් තෝරන්න.",
      step1Title: "1. AI බුද්ධි මොළය තෝරන්න",
      step2Title: "2. භාෂා සහ කථන මොඩල තෝරන්න (අවශ්‍ය දේ පමණි)",
      step3Title: "3. සම්බන්ධතා ක්‍රමය (Docker අවශ්‍ය නොවේ)",
      skipZeroDownloadBtn: "බාගැනීම් නොමැතිව දැන් අරඹන්න (0 MB)",
      saveAndDownloadBtn: "තේරීම් සුරකින්න සහ Settings වෙත යන්න",
      savingBtn: "සුරකිමින්...",
    },
  },

  ta: {
    langName: "தமிழ்",
    nav: {
      studio: "முகப்பு",
      models: "மாதிரிகள்",
      settings: "அமைப்புகள்",
      memory: "நினைவகம்",
      info: "வழிகாட்டி & அமைப்பு",
      homeHeader: "குரல் ஸ்டுடியோ & கணினி நிலை",
      modelsHeader: "AI, நினைவகம் & தொலைபேசி இயந்திரங்கள்",
      settingsHeader: "அமைப்புகள், பதிவிறக்கங்கள் & சேவைகள்",
      memoryHeader: "அறிவுத் தளம் & தனிப்பட்ட நினைவகம்",
      infoHeader: "இந்த கணினி பற்றி & அமைப்பு வழிகாட்டி",
      accountSettings: "பயனர் அமைப்புகள்",
      superadminRole: "முதன்மை நிர்வாகி",
      memberRole: "உறுப்பினர்",
      themeLight: "ஒளி தீம்",
      themeDark: "இருள் தீம்",
      connected: "இணைக்கப்பட்டது",
      reconnecting: "மீண்டும் இணைக்கிறது",
    },
    auth: {
      subtitle: "உள்ளூர் மும்மொழி குரல் RAG பாட் மற்றும் அறிவு நினைவகம்",
      signInTab: "உள்நுழைக",
      signUpTab: "மின்னஞ்சல் மூலம் பதிவு செய்க",
      emailLabel: "மின்னஞ்சல் முகவரி",
      passwordLabel: "கடவுச்சொல்",
      passwordPlaceholder: "உங்கள் கடவுச்சொல்லை உள்ளிடவும்",
      signInBtn: "உள்நுழையவும்",
      signingInBtn: "உள்நுழைகிறது...",
      presetAdmin: "முன்னிருப்பு நிர்வாகி",
      fillPreset: "நிரப்பு",
      localSecurity: "உள்ளூர் பாதுகாப்பு விவரங்கள்",
      localSecurityHint:
        "இயல்புநிலை கடவுச்சொல் 12345678 ஆகும். உள்நுழைந்த பிறகு பயனர் அமைப்புகளில் மாற்றவும்.",
      fullNameLabel: "முழு பெயர்",
      fullNamePlaceholder: "உங்கள் பெயர்",
      password8Plus: "கடவுச்சொல் (8+ எழுத்துக்கள்)",
      confirmPassword: "கடவுச்சொல்லை உறுதிப்படுத்தவும்",
      createAccountBtn: "கணக்கை உருவாக்கவும்",
      creatingAccountBtn: "உருவாக்குகிறது...",
      gmailNotice:
        "உள்ளூர் Gmail உள்நுழைவு செயலில் உள்ளது. Google OAuth க்கு .env இல் GOOGLE_CLIENT_ID ஐ அமைக்கவும்.",
      gmailAddress: "Gmail முகவரி",
      displayNameOptional: "காட்சிப் பெயர் (விருப்பம்)",
      continueGmailBtn: "Gmail உடன் தொடரவும்",
      connectingBtn: "இணைக்கிறது...",
      backToSignIn: "உள்நுழைவுக்குத் திரும்பு",
      orDivider: "அல்லது",
      signInGoogle: "Google உடன் உள்நுழைக",
      signInGmail: "Gmail உடன் உள்நுழைக",
      errPwdShort: "கடவுச்சொல் குறைந்தது 8 எழுத்துக்கள் இருக்க வேண்டும்.",
      errPwdMatch: "கடவுச்சொற்கள் பொருந்தவில்லை.",
    },
    account: {
      title: "பயனர் அமைப்புகள்",
      systemLangTitle: "கணினி காட்சி மொழி (System Language)",
      systemLangHint:
        "மெனுக்கள், பொத்தான்கள், சேவை நிலை மற்றும் அமைப்பு வழிகாட்டியை English, தமிழ் அல்லது සිංහල மொழிக்கு மாற்றவும்.",
      updateEmailTitle: "மின்னஞ்சலைப் புதுப்பிக்கவும்",
      emailAddressLabel: "மின்னஞ்சல் முகவரி",
      saveEmailBtn: "சேமி",
      emailUpdated: "மின்னஞ்சல் புதுப்பிக்கப்பட்டது",
      changePasswordTitle: "கடவுச்சொல்லை மாற்றவும்",
      currentPassword: "தற்போதைய கடவுச்சொல்",
      newPassword: "புதிய கடவுச்சொல் (8+ எழுத்துக்கள்)",
      updatePasswordBtn: "கடவுச்சொல்லை புதுப்பி",
      passwordUpdated: "கடவுச்சொல் மாற்றப்பட்டது",
      autoMemoryTitle: "தானியங்கி நினைவக கற்றல்",
      autoMemoryDesc:
        "இயக்கப்பட்டால் குரல் உரையாடல்கள் உங்கள் பாதுகாப்பான தனிப்பட்ட நினைவகத்தில் சேமிக்கப்படும்.",
      autoSaveOn: "தானியங்கி சேமிப்பு இயக்கம்",
      autoSaveOff: "தானியங்கி சேமிப்பு நிறுத்தம்",
      dangerZoneTitle: "ஆபத்து மண்டலம்: தரவை அழிக்கவும்",
      dangerZoneDesc:
        "சேமித்த உரையாடல்கள், அமர்வுகள் மற்றும் தனிப்பட்ட நினைவுகள் அனைத்தையும் நிரந்தரமாக அழிக்கும்.",
      clearAllBtn: "எனது எல்லா தரவையும் அழி",
      clearingBtn: "அழிக்கிறது...",
      clearAllConfirm:
        "இந்தக் கணக்கிலிருந்து அனைத்து உரையாடல்கள் மற்றும் நினைவுகளையும் அழிக்க வேண்டுமா?",
      signOutBtn: "வெளியேறு (Sign Out)",
      signedInAs: "உள்நுழைந்த முறை:",
    },
    backup: {
      btnLabel: "காப்பு / மீட்டமை",
      title: "நினைவகம் & அமைப்புகளை Export / Import செய்",
      subtitle:
        "அனைத்து ஆவணங்கள், நினைவுகள், உரையாடல்கள் மற்றும் அமைப்புகளை ஒரே கோப்பில் சேமிக்கவும் அல்லது மீட்டமைக்கவும்.",
      exportTab: "Export (கோப்பாக சேமி)",
      importTab: "Import / Restore (மீட்டமை)",
      includeSecretsLabel: "மறைகுறியாக்கப்பட்ட API விசைகள் & SIP கடவுச்சொற்களைச் சேர்",
      includeSecretsHint:
        "உங்கள் Gemini, OpenAI, Supermemory API விசைகள் மற்றும் SIP கடவுச்சொற்களை பாதுகாப்புச் சொல்லால் மறைகுறியாக்கும்.",
      passphraseLabel: "காப்பு பாதுகாப்புச் சொல் (6+ எழுத்துகள்)",
      passphrasePlaceholder: "விசைகளைப் பாதுகாக்க கடவுச்சொல்",
      passphraseHint: "மற்றொரு கணினியில் மீட்டமைக்கும்போது இந்தக் கடவுச்சொல் தேவைப்படும்.",
      exportBtn: "ஒரே Backup கோப்பைப் பதிவிறக்கு",
      exportingBtn: "உருவாக்குகிறது...",
      exportSuccess: "Backup கோப்பு பதிவிறக்கப்பட்டது",
      selectFilePrompt: "மீட்டமைக்க .voicerag-backup.json கோப்பைத் தேர்ந்தெடுக்கவும்",
      invalidFileError: "தேர்ந்தெடுத்த கோப்பு சரியான Voice RAG Bot backup கோப்பு அல்ல.",
      previewTitle: "Backup முன்னோட்டம்",
      encryptedSecretsBadge: "மறைகுறியாக்கப்பட்ட API விசைகள் உள்ளன",
      noSecretsBadge: "அமைப்புகள் & நினைவகம் மட்டும் (விசைகள் இல்லை)",
      scopeSystem: "முழு கணினி Backup",
      scopeUser: "தனிப்பட்ட கணக்கு Backup",
      docsLabel: "ஆவணங்கள்",
      memoriesLabel: "நினைவுகள்",
      sessionsLabel: "அமர்வுகள்",
      glossariesLabel: "அகராதிகள்",
      restoreModeLabel: "மீட்டமைப்பு முறை",
      modeReplaceLabel: "மாற்றி மீட்டமை (Replace)",
      modeReplaceHint: "தற்போதைய தரவை நீக்கி backup நிலையில் உள்ளபடி மீட்டமைக்கும்.",
      modeMergeLabel: "இணைத்து மீட்டமை (Merge)",
      modeMergeHint: "தற்போதைய நினைவுகளை வைத்து backup தரவைச் சேர்க்கும்.",
      restoreSettingsCheck: "கணினி மற்றும் UI அமைப்புகளை மீட்டமை",
      restoreMemoryCheck: "நினைவகம், ஆவணங்கள் & உரையாடல்களை மீட்டமை",
      unlockPassphraseLabel: "Backup பாதுகாப்புச் சொல் (விசைகளைத் திறக்க)",
      unlockPassphrasePlaceholder: "Export செய்யும்போது பயன்படுத்திய கடவுச்சொல்",
      restoreBtn: "இப்போது மீட்டமை",
      restoringBtn: "மீட்டமைக்கிறது...",
      restoreSuccess: "நினைவகம் மற்றும் அமைப்புகள் வெற்றிகரமாக மீட்டமைக்கப்பட்டன.",
    },
    diagnostics: {
      title: "நேரடி கணினி ஆரோக்கியம் & அமைப்பு சோதனை",
      subtitle:
        "தேவையான அனைத்து கருவிகளும் சரியாக இயங்கினால் மட்டுமே 'தயார் (Ready)' எனக் காட்டும். அமைப்பு குறைபாடு இருந்தால் 'அமைப்பு வழிகாட்டி' பொத்தானை அழுத்தவும்.",
      overallReady: "அனைத்து சேவைகளும் தயார்",
      overallActionNeeded: "அமைப்பு தேவை",
      overallPartial: "எச்சரிக்கைகளுடன் இயங்குகிறது",
      overallChecking: "சோதிக்கிறது...",
      badgeReady: "தயார்",
      badgeWarn: "எச்சரிக்கை",
      badgeSetupNeeded: "அமைப்பு தேவை",
      badgeChecking: "சோதிக்கிறது",
      refreshBtn: "மீண்டும் சோதி",
      setupGuideBtn: "அமைக்கும் முறை",
      fixInModelsBtn: "Models செல்லுங்கள்",
      fixInMemoryBtn: "Memory செல்லுங்கள்",
      showAllBtn: "அனைத்தையும் காட்டு",
      hideHealthyBtn: "சிக்கல்களை மட்டும் காட்டு",
      minimizeBtn: "சுருக்கு",
      expandBtn: "விரி",
      layoutResetBtn: "இயல்புநிலை வரிசை",
      layoutMoveUp: "மேலே நகர்த்து",
      layoutMoveDown: "கீழේ நகர்த்து",
      layoutDragTitle: "வரிசையை மாற்ற இழுக்கவும்",
      layoutSplitBtn: "2-நெடுவரிசை",
      layoutStackBtn: "அடுக்கு",
      sectionLabels: {
        controls: "மொழி & முறை கட்டுப்பாடுகள்",
        visualizer: "மைக்ரோஃபோன் & ஒலி அலை",
        transcript: "உரையாடல் & உரை பெட்டி",
      },
      serviceLabels: {
        llm: "AI அறிவு மூளை (LLM)",
        whisper: "பேச்சு அறிதல் (Whisper STT)",
        vad: "குரல் செயல்பாடு & இடைமறிப்பு (Silero VAD)",
        nllb: "இணையமில்லா மொழிபெயர்ப்பு (NLLB-200)",
        tts: "குரல் வெளியீடு (Piper / MMS)",
        memory: "நினைவகம் & RAG அறிவுத் தளம்",
        telephony: "தொலைபேசி இணைப்பு / குரல் பரிமாற்றம் (SIP)",
      },
      messages: {
        checkingHealth: "உள்ளூர் சேவைகள் மற்றும் API இணைப்புகளைச் சோதிக்கிறது...",
        llmReady: "இணைக்கப்பட்டு சரிபார்க்கப்பட்டது.",
        llmFallback:
          "AI சேவை சரியாக இணைக்கப்படவில்லை — அடிப்படை இணையமில்லா மொழிபெயர்ப்பு மட்டுமே இயங்குகிறது.",
        whisperAllReady: "3 மொழிகளும் தயார் (சிங்களம் :8081, தமிழ் :8082, ஆங்கிலம் :8084).",
        whisperPartial: "சில மொழி Whisper சேவையகங்கள் இயங்கவில்லை.",
        whisperOffline: "Whisper பேச்சு அறிதல் சேவையகங்கள் இயங்கவில்லை.",
        vadOnnx: "Silero VAD செயலில் உள்ளது (பேசும்போது AI-ஐ உடனே நிறுத்த முடியும்).",
        vadFallback: "அடிப்படை ஒலி அளவு மட்டுமே செயலில் உள்ளது (Silero VAD ஏற்றப்படவில்லை).",
        nllbReady: "NLLB-200 மொழிபெயர்ப்பு மாதிரி தயார்.",
        nllbMissing: "NLLB-200 மாதிரி ஏற்றப்படவில்லை.",
        ttsReady: "சிங்களம், தமிழ் மற்றும் ஆங்கில குரல்கள் தயாராக உள்ளன.",
        ttsPartial: "சில குரல் மாதிரிகள் கிடைக்கவில்லை அல்லது ஏற்றப்படுகின்றன.",
        memoryExternalOk: "உள்ளூர் SQLite மற்றும் வெளிப்புற நினைவக சேவையகம் இணைக்கப்பட்டுள்ளது.",
        memoryExternalDown:
          "வெளிப்புற நினைவக சேவையகம்/API சரிபார்க்கப்படவில்லை (உள்ளூர் SQLite தரவைப் பாதுகாக்கிறது).",
        memoryLocalOk: "இலவச MIT உள்ளூர் நினைவக இயந்திரம் (SQLite) சரியாக இயங்குகிறது.",
        memoryOffline: "MCP நினைவக சேவையை அணுக முடியவில்லை.",
        transportBrowserOk: "உலாவி WebSocket ஸ்டுடியோ செயலில் உள்ளது (தொலைபேசி சேவையகம் தேவையில்லை).",
        transportConnected: "தொலைபேசி / SIP சேவையகம் அழைப்புகளுக்குத் தயார்.",
        transportPartial: "முதன்மை சேவையகம் செயலில் உள்ளது, ஆனால் SIP Bridge/PBX அமைப்பு தேவை.",
        transportOffline: "தேர்ந்தெடுக்கப்பட்ட SIP / தொலைபேசி சேவையகத்தை அணுக முடியவில்லை.",
      },
    },
    studio: {
      modeConversation: "இருவர் உரையாடல்",
      modeTranslator: "நேரடி மொழிபெயர்ப்பாளர்",
      modeConvHint: "இயல்பாகப் பேசுங்கள். AI பேசும்போது எந்நேரமும் குறுக்கிட்டுப் பேசலாம்.",
      modeTransHint: "ஆவணங்கள் மற்றும் அகராதிகளின் அடிப்படையில் துல்லியமான மொழிபெயர்ப்பு.",
      spokenLang: "நீங்கள் பேசும் மொழி",
      replyLang: "பதில் மொழி",
      sourceLang: "மூல மொழி",
      targetLang: "இலக்கு மொழி",
      swapLangsTitle: "மொழிகளை மாற்றுக",
      autoDetectBtn: "தானியங்கி மொழி கண்டறிதல்",
      lockedBtn: "கண்டிப்பான பூட்டு",
      voiceLabel: "குரல் தேர்வு",
      domainLabel: "துறை",
      dialectLabel: "தமிழ் வட்டார வழக்கு",
      femaleLabel: "பெண் குரல்",
      maleLabel: "ஆண் குரல்",
      domains: {
        general: "பொதுவானது",
        medical: "மருத்துவம்",
        legal: "சட்டம்",
        civic: "அரசு சேவை",
      },
      dialects: {
        standard: "பொதுத் தமிழ்",
        jaffna: "யாழ்ப்பாணத் தமிழ்",
        upcountry: "மலையகத் தமிழ்",
      },
      startConvBtn: "உரையாடலைத் தொடங்கு",
      stopConvBtn: "உரையாடலை நிறுத்து",
      speakNowBtn: "இப்போது பேசுங்கள்",
      stopMicBtn: "மைக்கை நிறுத்து",
      clearBtn: "அழி",
      ttsOn: "குரல் இயக்கம்",
      ttsMuted: "குரல் முடக்கம்",
      echoGuardOn: "எதிரொலி பாதுகாப்பு",
      fullDuplex: "முழு இருவழி",
      subsystemsTitle: "உப-அமைப்புகள் & அளவீடுகள்",
      composePlaceholderConv: "உங்கள் மொழியில் தட்டச்சு செய்யவும் அல்லது பேசவும் — AI பதில் அளிக்கும்",
      composePlaceholderTrans: "மொழிபெயர்க்க உரையை உள்ளிடவும்",
      sendMessageBtn: "அனுப்பு",
      sendTextBtn: "மொழிபெயர்",
      emptyConvTitle: "சிங்களம், தமிழ் & ஆங்கில குரல் உரையாடலுக்குத் தயார்",
      emptyConvDesc: "மேலே உள்ள சேவை நிலையைச் சரிபார்த்து, 'உரையாடலைத் தொடங்கு' என்பதை அழுத்தவும்.",
      emptyTransTitle: "நேரடி மும்மொழி மொழிபெயர்ப்புக்குத் தயார்",
      emptyTransDesc:
        "'இப்போது பேசுங்கள்' என்பதை அழுத்தவும் அல்லது Memory-இல் PDF/Excel கோப்புகளைப் பதிவேற்றவும்.",
      userSpeaker: "பயனர்",
      botReply: "பாட் பதில்",
      translationLabel: "மொழிபெயர்ப்பு",
      speakAction: "பேசு",
      saveMemoryAction: "நினைவகத்தில் சேமி",
      savedAction: "சேமிக்கப்பட்டது",
      interrupted: "நிறுத்தப்பட்டது",
      thinking: "சிந்திக்கிறது",
      refining: "செம்மைப்படுத்துகிறது",
      interruptedText: "பயனரால் நிறுத்தப்பட்டது.",
      preparingReply: "குரல் பதில் தயாராகிறது",
      refiningTranslation: "மொழிபெயர்ப்பு தயாராகிறது",
      switchDirectionTitle: "உரை திசையை மாற்று",
    },
    models: {
      superadminLockNotice:
        "நீங்கள் உறுப்பினராக உள்நுழைந்துள்ளீர்கள். AI, நினைவகம் அல்லது SIP அமைப்புகளை மாற்ற முதன்மை நிர்வாகி அனுமதி தேவை.",
      aiTitle: "AI மூளை சேவை & வழங்குநர் அமைப்பு",
      aiSubtitle:
        "Google Gemini, உள்ளூர் Ollama அல்லது பிற AI மாதிரிகளைத் தேர்ந்தெடுக்கவும்.",
      providerLabel: "AI வழங்குநர்",
      modelLabel: "மாதிரி (Model ID)",
      refreshModels: "பட்டியலைப் புதுப்பி",
      baseUrlLabel: "API முகவரி (Base URL)",
      apiKeySavedHint: "SQLite பெட்டகத்தில் மறைகுறியாக்கப்பட்ட API விசை உள்ளது",
      apiKeyLabel: "API விசை (Key)",
      keepSavedKey: "சேமித்த விசையை வைத்திருக்க காலியாக விடவும்",
      pasteApiKey: "உங்கள் API விசையை இங்கே ஒட்டவும்",
      checkModelBtn: "API & மாதிரியைச் சோதி",
      saveActivateBtn: "சேமி & இயக்கு",
      checking: "சோதிக்கிறது...",
      savedLocally: "SQLite-இல் பாதுகாக்கப்பட்டது",
      memTitle: "இலவச MIT நினைவகம் & RAG இயந்திரம்",
      memSubtitle:
        "OpenViking, Hindsight மற்றும் Supermemory இடையே மாறவும். உள்ளூர் இயந்திரம் இணையம் இன்றி இயங்கும்.",
      memActiveMode: "செயல்பாட்டு முறை",
      memLocalMit: "உள்ளூர் MIT (SQLite)",
      memExternalServer: "வெளிப்புற சேவையகம் / Cloud API",
      memNamespace: "பெயர்வெளி (Namespace)",
      memSupermemoryKey: "Supermemory Cloud API விசை",
      memExternalUrl: "வெளிப்புற சேவையக முகவரி",
      memTestBtn: "இணைப்பைச் சோதி",
      memTesting: "சோதிக்கிறது...",
      memSaveBtn: "இயந்திரத்தைச் சேமி",
      memNote:
        "வெளிப்புற பயன்முறையிலும், உங்கள் உள்ளூர் SQLite இயந்திரம் காப்புப்பிரதியை வைத்திருக்கும்.",
      transportTitle: "குரல் பரிமாற்றம் & SIP / PBX தொலைபேசி",
      transportSubtitle:
        "LiveKit SIP, Asterisk, FreeSWITCH, OpenSIPS, Pipecat அல்லது Jambonz மூலம் தொலைபேசி இணைப்பை அமைக்கவும்.",
      transportEngineLabel: "குரல் பரிமாற்ற இயந்திரம்",
      codecLabel: "ஆடியோ கோடெக்",
      pbxDomainLabel: "PBX / SIP சேவையக டொமைன்",
      pbxUsernameLabel: "SIP பயனர்பெயர்",
      pbxPasswordLabel: "PBX SIP கடவுச்சொல்",
      pbxFallbackExtLabel: "மனித உதவியாளர் எண் (Extension)",
      sipPortLabel: "SIP போர்ட்",
      rtpRangeLabel: "RTP ஆடியோ போர்ட் வரம்பு",
      testConnectionBtn: "இணைப்பைச் சோதி",
      testingBtn: "சோதிக்கிறது...",
      saveTransportBtn: "சேமி & இயக்கு",
      browserWsStayActive: "SIP இயக்கத்தில் இருந்தாலும் உலாவி ஸ்டுடியோ தொடர்ந்து இயங்கும்.",
      voicesTitle: "மும்மொழி குரல் மாதிரிகள்",
      voicesSubtitle: "சிங்களம், தமிழ் மற்றும் ஆங்கிலத்திற்கான உள்ளூர் Piper / MMS குரல்கள்.",
      onnxLoaded: "ONNX தயார்",
      initializing: "ஏற்றப்படவில்லை",
      selectedBtn: "தேர்ந்தெடுக்கப்பட்டது",
      useBtn: "பயன்படுத்து",
      testVoiceBtn: "சோதி",
      asteriskAriUrl: "Asterisk ARI REST முகவரி",
      asteriskAriUser: "ARI பயனர்பெயர்",
      asteriskAriPass: "ARI கடவுச்சொல்",
      asteriskAudioSocketPort: "AudioSocket TCP போர்ட்",
      freeswitchEslHost: "FreeSWITCH ESL Host",
      freeswitchEslPort: "ESL TCP போர்ட்",
      freeswitchEslPass: "ESL கடவுச்சொல்",
      opensipsMiUrl: "OpenSIPS MI HTTP முகவரி",
    },
    memory: {
      title: "அறிவுத் தளம் & நினைவக மேலாளர்",
      subtitle: "ஆவணங்கள், SQL திட்டங்கள், சொற்களஞ்சியம் மற்றும் தனிப்பட்ட நினைவுகள்.",
      docsLabel: "பதிவு செய்யப்பட்ட ஆவணங்கள்",
      docsUnit: "ஆவணங்கள்",
      glossariesLabel: "சொற்களஞ்சியம்",
      glossariesUnit: "சொற்கள்",
      schemasLabel: "SQL & திட்ட மூலங்கள்",
      schemasUnit: "கோப்புகள்",
      userMemoryLabel: "பயனர் நினைவகம்",
      savedTurnsFmt: "சேமித்தவை",
      clearPersonalBtn: "தனிப்பட்ட நினைவை அழி",
      allEntriesTab: "அனைத்தும்",
      memoriesTab: "நினைவுகள்",
      glossariesTab: "சொற்களஞ்சியம்",
      addEntryBtn: "புதியது சேர்",
      hideActionsBtn: "மறை",
      uploadFileBtn: "கோப்பு / Schema",
      saveMemBtn: "நினைவைச் சேமி",
      glossaryTermBtn: "சொல் சேர்",
      nonAdminNotice:
        "பொது ஆவணங்களைப் பதிவேற்ற நிர்வாகி அனுமதி தேவை. உங்கள் தனிப்பட்ட நினைவுகளைக் கீழே நிர்வகிக்கலாம்.",
      uploadPrompt:
        "PDF, Excel (.xlsx), CSV, Word (.docx), SQL Schema, JSON அல்லது SQLite DB கோப்பைத் தேர்ந்தெடுக்கவும்",
      uploadIndexing: "உரையைப் பிரித்து நினைவகத்தில் சேர்க்கிறது...",
      uploadSending: "கோப்பு பதிவேற்றப்படுகிறது",
      uploadSuccess: "வெற்றிகரமாகப் பதிவேற்றப்பட்டுச் சேர்க்கப்பட்டது!",
      uploadFailed: "பதிவேற்றம் தோல்வி",
      uploadLimitHint: "அதிகபட்சம் 15 MB வரை கோப்புகள் சரிபார்க்கப்பட்டு சேர்க்கப்படும்.",
      dragHint: "முன்னுரிமையை மாற்ற நினைவக உருப்படிகளை இழுத்து வரிசைப்படுத்தவும்.",
      noMemoriesMatch: "பொருந்தும் தனிப்பட்ட நினைவுகள் இன்னும் இல்லை.",
      noEntriesYet: "பொருந்தும் ஆவணங்கள் அல்லது நினைவுகள் இன்னும் இல்லை.",
    },
    info: {
      pageTitle: "கணினி அறிமுகம் & எளிய அமைப்பு வழிகாட்டி",
      pageSubtitle:
        "தொழில்நுட்பம் தெரியாதவர்களும் எளிதாகப் புரிந்துகொள்ளும் வகையில் Voice RAG Bot-இன் ஒவ்வொரு கருவியும் அவற்றை அமைக்கும் முறையும்.",
      howItWorksTitle: "கணினி எவ்வாறு செயல்படுகிறது (4 எளிய படிகள்)",
      howItWorksSteps: [
        "1. கேட்பது (Silero VAD + Whisper): உங்கள் குரல் அல்லது தொலைபேசி அழைப்பு Silero VAD வழியாகச் சென்று, Whisper AI மூலம் சிங்களம், தமிழ் அல்லது ஆங்கில உரையாக மாறுகிறது.",
        "2. நினைவில் இருந்து தேடுவது (OpenViking / Hindsight / Supermemory): பதில் சொல்வதற்கு முன் உங்கள் PDF, Excel கோப்புகள் மற்றும் பழைய உரையாடல்களைத் தேடி உண்மையான தகவல்களை எடுக்கிறது.",
        "3. சிந்தித்தல் & மொழிபெயர்ப்பு (Gemini / Ollama + NLLB-200): AI மூளை உங்கள் தகவல்களைக் கொண்டு சரியான பதிலை உருவாக்குகிறது. இணையம் இல்லாதபோது NLLB-200 மொழிபெயர்க்கிறது.",
        "4. பேசுவது (Piper / MMS + SIP): இயற்கையான குரலில் கணினி அல்லது தொலைபேசி (LiveKit SIP, Asterisk, FreeSWITCH, OpenSIPS) வழியாகப் பேசுகிறது.",
      ],
      searchPlaceholder: "ஒரு கருவியைத் தேடுங்கள் (எ.கா: Gemini, OpenSIPS, Asterisk, Whisper)...",
      categories: {
        all: "அனைத்து கருவிகள்",
        ai_speech: "AI மூளை & பேச்சு",
        memory: "நினைவகம் & RAG",
        telephony: "தொலைபேசி & SIP",
        security: "பாதுகாப்பு",
      },
      whatIsItTitle: "இது என்ன? (எளிய விளக்கம்)",
      whyUsedTitle: "இங்கே ஏன் பயன்படுத்துகிறோம்?",
      howToSetupTitle: "படிப்படியான அமைப்பு முறை",
      liveStatusLabel: "தற்போதைய நிலை",
      openInModelsBtn: "Models-இல் அமை",
      openInMemoryBtn: "Memory செல்லுங்கள்",
      backToHomeBtn: "முகப்புக்குச் செல்",
      focusedBanner: "முகப்பில் தேர்ந்தெடுக்கப்பட்ட சேவைக்கான அமைப்பு வழிகாட்டி:",
      clearFocusBtn: "அனைத்து வழிகாட்டிகளையும் காட்டு",
      noResults: "உங்கள் தேடலுக்குப் பொருந்தும் கருவிகள் இல்லை.",
    },
    settings: {
      pageTitle: "அமைப்புகள், மாதிரி பதிவிறக்கங்கள் & சேவைகள்",
      pageSubtitle:
        "உங்களுக்குத் தேவையான குரல் & AI மாதிரிகளை மட்டும் பதிவிறக்கவும். எந்நேரமும் இடைநிறுத்தவோ (Pause) ரத்து செய்யவோ முடியும்.",
      tabDownloads: "மாதிரிகள் & பதிவிறக்கங்கள்",
      tabServices: "சேவைகள் & விருப்ப Docker",
      tabGeneral: "பொது & கணக்கு",
      reopenWizardBtn: "அமைப்பு வழிகாட்டியைத் திற",
      openAccountBtn: "கணக்கு & காப்பு",
      freeSpaceLabel: "காலி இடம்",
      pauseAllBtn: "அனைத்தையும் இடைநிறுத்து",
      resumeAllBtn: "அனைத்தையும் தொடர்",
      cancelAllBtn: "அனைத்தையும் நிறுத்து",
      downloadBtn: "பதிவிறக்கு",
      pauseBtn: "இடைநிறுத்து",
      resumeBtn: "தொடர்",
      stopCancelBtn: "நிறுத்து",
      deleteBtn: "நீக்கு",
      retryBtn: "மீண்டும் முயற்சி",
      startServiceBtn: "தொடங்கு",
      stopServiceBtn: "நிறுத்து",
      restartServiceBtn: "மீண்டும் தொடங்கு",
      pullDockerBtn: "Image பதிவிறக்கு",
      stopPullDockerBtn: "நிறுத்து",
      removeDockerBtn: "நீக்கு",
      startDockerDesktopBtn: "Docker Desktop தொடங்கு",
      zeroDockerBanner:
        "நற்செய்தி: சாதாரண பயன்பாட்டிற்கு Docker தேவையில்லை! குரல் உரையாடல், ஆவணத் தேடல், Cloud AI மற்றும் Ollama நேரடியாக இயங்கும்.",
      noAdminNotice:
        "கணினி மாதிரிகளைப் பதிவிறக்கவோ சேவைகளைத் தொடங்கவோ முதன்மை நிர்வாகி அனுமதி தேவை.",
    },
    wizard: {
      title: "நல்வரவு! உங்கள் மாதிரிகள் & சேவைகளைத் தேர்ந்தெடுக்கவும்",
      subtitle:
        "கணினி எவ்வித கனமான மாதிரிகளும் Docker-உம் இன்றி எளிமையாகத் தொடங்கியுள்ளது. உங்களுக்குத் தேவையானவற்றை மட்டும் தேர்ந்தெடுக்கவும்.",
      step1Title: "1. AI மூளையைத் தேர்ந்தெடுக்கவும்",
      step2Title: "2. மொழிகள் & குரல் பதிவிறக்கங்களைத் தேர்ந்தெடுக்கவும்",
      step3Title: "3. இணைப்பு முறை (Docker தேவையில்லை)",
      skipZeroDownloadBtn: "பதிவிறக்கமின்றி இப்போதே தொடங்கு (0 MB)",
      saveAndDownloadBtn: "சேமித்து Settings திறக்கவும்",
      savingBtn: "சேமிக்கிறது...",
    },
  },
};

export function getCopy(lang: UiLanguage): UiCopy {
  return I18N[lang] ?? I18N.en;
}
