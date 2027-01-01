import type { Language } from "../types";

export interface TranslationDict {
  brandTag: string;
  navHome: string;
  navAssistant: string;
  navChat: string;
  navOcr: string;
  navVoiceVideo: string;
  navLinks: string;
  navMod: string;
  navGps: string;
  navNetwork: string;
  navAdmin: string;
  zeroDataNote: string;
  noFaceIdNote: string;
  chatUnverifiedTop: string;
  chatLiveTop: string;
  heroTitle: string;
  heroDesc: string;
  heroOpenChat: string;
  heroCheckLink: string;
  heroMeta: string;
  charterTitle: string;
  charterText: string;
  mod1Title: string;
  mod1Desc: string;
  mod2Title: string;
  mod2Desc: string;
  mod3Title: string;
  mod3Desc: string;
  mod4Title: string;
  mod4Desc: string;
  mod5Title: string;
  mod5Desc: string;
  mod6Title: string;
  mod6Desc: string;
  mod7Title: string;
  mod7Desc: string;
  mod8Title: string;
  mod8Desc: string;
  mod9Title: string;
  mod9Desc: string;
  openModule: string;
  // Chat
  chatTitle: string;
  chatSub: string;
  testLiveBtn: string;
  testingLiveBtn: string;
  newChatBtn: string;
  chatDemoStatus: string;
  chatLiveStatusPrefix: string;
  chatNoticeUnverified: string;
  chatNoticeLivePrefix: string;
  chatWelcome: string;
  chatChip1: string;
  chatChip1Prompt: string;
  chatChip2: string;
  chatChip2Prompt: string;
  chatChip3: string;
  chatChip3Prompt: string;
  chatPlaceholder: string;
  sendBtn: string;
  chatThinking: string;
  chatFallbackBtn: string;
  // OCR
  ocrTitle: string;
  ocrSub: string;
  faceLockTitle: string;
  faceLockText: string;
  uploadHint: string;
  chooseImgBtn: string;
  runOcrBtn: string;
  clearBtn: string;
  ocrOutputTitle: string;
  ocrWaiting: string;
  // Voice & Video
  voiceTitle: string;
  voiceSub: string;
  voiceNote: string;
  startMicBtn: string;
  listeningBtn: string;
  demoVoiceBtn: string;
  stopAudioBtn: string;
  voiceReady: string;
  videoTitle: string;
  videoSub: string;
  videoPrivacy: string;
  camOffText: string;
  startCamBtn: string;
  stopCamBtn: string;
  demoVideoBtn: string;
  videoReady: string;
  // Links
  linkTitle: string;
  linkSub: string;
  testSafeLink: string;
  testRiskyLink: string;
  testPunyLink: string;
  analyzeUrlBtn: string;
  linkDisclaimer: string;
  linkInvalid: string;
  // Moderation
  modTitle: string;
  modSub: string;
  modSampleClean: string;
  modSampleLeak: string;
  modPlaceholder: string;
  checkContentBtn: string;
  modSafeTitle: string;
  modSafeText: string;
  // Admin
  adminGateTitle: string;
  adminGateSub: string;
  adminSecurityNote: string;
  adminSetupLabel: string;
  adminLoginLabel: string;
  adminSetupBtn: string;
  adminLoginBtn: string;
  adminDashTitle: string;
  adminDashSub: string;
  lockSessionBtn: string;
  policyTitle: string;
  polFace: string;
  polPii: string;
  polKeys: string;
  polStore: string;
  serviceMatrixTitle: string;
  auditLogTitle: string;
  clearLogsBtn: string;
  auditEmpty: string;
  // Mobile bottom nav
  mHome: string;
  mChat: string;
  mOcr: string;
  mLinks: string;
  mMore: string;
  moreTitle: string;
  closeLabel: string;
  // GPS Intelligence
  gpsTitle: string;
  gpsSub: string;
  gpsPrivacyNote: string;
  gpsGetBtn: string;
  gpsGettingBtn: string;
  gpsWatchStartBtn: string;
  gpsWatchStopBtn: string;
  gpsNoFixTitle: string;
  gpsNoFixSub: string;
  gpsLat: string;
  gpsLng: string;
  gpsAcc: string;
  gpsTime: string;
  gpsShareTitle: string;
  gpsShareSub: string;
  gpsShareConsent: string;
  gpsShareCreateBtn: string;
  gpsShareStopBtn: string;
  gpsCopyLinkBtn: string;
  gpsCopied: string;
  gpsHistoryTitle: string;
  gpsHistoryToggle: string;
  gpsHistoryClearBtn: string;
  gpsHistoryEmpty: string;
  gpsViewerTitle: string;
  gpsViewerSub: string;
  gpsOpenViewerBtn: string;
  // Approximate Location Intelligence
  gpsTabOwn: string;
  gpsTabViewer: string;
  gpsTabApprox: string;
  approxTitle: string;
  approxSub: string;
  approxCharter: string;
  approxPhoneTitle: string;
  approxPhoneSub: string;
  approxPhonePlaceholder: string;
  approxPhoneCheckBtn: string;
  approxPhonePublicToggle: string;
  approxCheckingBtn: string;
  approxIpTitle: string;
  approxIpSub: string;
  approxIpPlaceholder: string;
  approxIpConsent: string;
  approxIpLookupBtn: string;
  approxMyIpBtn: string;
  approxCirclesTitle: string;
  approxCirclesSub: string;
  approxDistinctionTitle: string;
  approxHistLabel: string;
  approxHistDesc: string;
  approxIpEstLabel: string;
  approxIpEstDesc: string;
  approxLiveGpsLabel: string;
  approxLiveGpsDesc: string;
  approxConfidence: string;
  approxDataSource: string;
  approxClearRegionBtn: string;
  approxNotGpsBadge: string;
  approxMapHintTitle: string;
  approxMapHintSub: string;
  // Network Intelligence
  netTitle: string;
  netSub: string;
  netCharter: string;
  netTabIp: string;
  netTabDomain: string;
  netIpPlaceholder: string;
  netDomainPlaceholder: string;
  netConsent: string;
  netAnalyzeBtn: string;
  netAnalyzingBtn: string;
  netMyIpBtn: string;
  netSampleBtn: string;
  netConfidence: string;
  netRiskScore: string;
  netSourcesTitle: string;
}

export const translations: Record<Language, TranslationDict> = {
  en: {
    brandTag: "Privacy-First Intelligence",
    navHome: "Home",
    navAssistant: "Personal Assistant",
    navChat: "AI Chat Assistant",
    navOcr: "Image & OCR",
    navVoiceVideo: "Voice & Video",
    navLinks: "Link Safety",
    navMod: "Content Moderation",
    navGps: "GPS Intelligence",
    navNetwork: "Network Intelligence",
    navAdmin: "Admin Dashboard",
    zeroDataNote: "Zero personal data collected",
    noFaceIdNote: "No face ID policy",
    chatUnverifiedTop: "Chat: Demo (Unverified)",
    chatLiveTop: "Chat: LIVE Gemini",
    heroTitle: "Welcome to ASURA AI",
    heroDesc:
      "A beginner-friendly, privacy-first safety workspace. Chat with Gemini in any language, check suspicious links, moderate drafts, and inspect media locally with honest live vs. demo labels.",
    heroOpenChat: "Open AI Chat",
    heroCheckLink: "Check a Link",
    heroMeta: "Android & desktop ready · Hindi & English · Local-first privacy",
    charterTitle: "Privacy & transparency charter",
    charterText:
      "We do not collect unnecessary personal data. Private individuals are never identified from photographs or video. API keys and passcodes never appear in frontend code. Features labeled Demo are simulated locally.",
    mod1Title: "1. AI Chat Assistant",
    mod1Desc:
      "Multilingual Gemini chat (Hindi, English, and all major languages) with session context memory through our server-side integration.",
    mod2Title: "2. Image Analysis & OCR",
    mod2Desc:
      "Reads real local image properties in your browser and previews simulated OCR text. Face identification is locked off.",
    mod3Title: "3. Voice & Video Assistant",
    mod3Desc:
      "Uses your browser's native speech tools and private on-device camera preview paired with simulated demo replies.",
    mod4Title: "4. Suspicious Link Checker",
    mod4Desc:
      "Analyzes URLs locally for HTTPS, raw IPs, punycode lookalikes, shorteners, credential tricks, and phishing keywords.",
    mod5Title: "5. Social Content Moderation",
    mod5Desc:
      "Scans drafts client-side for phone numbers, emails, card-like IDs, spam phrasing, and harsh language before posting.",
    mod6Title: "6. Secure Admin Dashboard",
    mod6Desc:
      "Server-verified passcode access with salted hashing, rate limiting, live connection status, and in-memory audit log.",
    mod7Title: "7. GPS Intelligence",
    mod7Desc:
      "Live browser GPS, consent-based sharing, Indian telecom circle lookup, and approximate IP regions on a dark map.",
    mod8Title: "8. Network Intelligence",
    mod8Desc:
      "Real public IP, ISP/ASN, VPN/proxy, threat-DB, DNS, TLS, and RDAP analysis with approximate region mapping.",
    mod9Title: "9. Personal Voice Assistant",
    mod9Desc:
      "Hindi & English voice companion with Normal Mode & Original Form, owner PIN verification, Self-Protection Mode, and Android readiness.",
    openModule: "Open module",
    // Chat
    chatTitle: "AI Chat Assistant",
    chatSub: "Ask anything in Hindi, English, or any major language. Remembers this session.",
    testLiveBtn: "Test Live API",
    testingLiveBtn: "Testing...",
    newChatBtn: "New Chat",
    chatDemoStatus: "DEMO MODE — Unverified",
    chatLiveStatusPrefix: "LIVE MODE",
    chatNoticeUnverified:
      "Unverified Demo status: Send a message or click Test Live API to verify a real Gemini response before switching to LIVE MODE.",
    chatNoticeLivePrefix:
      "Connected to Gemini via server-side integration. Conversation context is kept for this session only (no server retention).",
    chatWelcome:
      "Hello! I am ASURA AI. Send a message in Hindi, English, or any language—or click Test Live API to confirm the live Gemini connection.",
    chatChip1: "What can ASURA AI do?",
    chatChip1Prompt: "What can ASURA AI help me with in simple terms?",
    chatChip2: "ऑनलाइन धोखाधड़ी से कैसे बचें?",
    chatChip2Prompt: "ऑनलाइन धोखाधड़ी और नकली लिंक से कैसे बचें? सरल शब्दों में बताएं।",
    chatChip3: "Français (Multilingual)",
    chatChip3Prompt: "Explique la cybersécurité en français simplement.",
    chatPlaceholder: "Type in English, हिंदी, or any major language...",
    sendBtn: "Send",
    chatThinking: "Gemini is thinking...",
    chatFallbackBtn: "Use offline demo reply",
    // OCR
    ocrTitle: "Image Analysis with OCR",
    ocrSub: "Inspect image metadata locally and preview simulated text extraction.",
    faceLockTitle: "Privacy guardrail active",
    faceLockText:
      "ASURA AI never identifies, tags, or recognizes private individuals from photographs. Facial recognition is permanently disabled.",
    uploadHint: "Choose a PNG, JPG, or WebP image (stays 100% on your device)",
    chooseImgBtn: "Choose Image",
    runOcrBtn: "Run Demo OCR Scan",
    clearBtn: "Clear",
    ocrOutputTitle: "Metadata & Demo OCR Output",
    ocrWaiting: "Waiting for an image...",
    // Voice & Video
    voiceTitle: "Voice Assistant",
    voiceSub: "Browser Web Speech API paired with demo AI replies.",
    voiceNote:
      "Voice recognition and speech playback run natively in your browser (requires HTTPS). Replies are local demo responses.",
    startMicBtn: "Start Listening",
    listeningBtn: "Listening... Stop",
    demoVoiceBtn: "Try Demo Query",
    stopAudioBtn: "Stop Audio",
    voiceReady: "Ready. Tap Start Listening or Try Demo Query.",
    videoTitle: "Video Assistant",
    videoSub: "Private local camera preview with simulated scene check.",
    videoPrivacy:
      "Camera video stays strictly in device memory. Never recorded, never uploaded, and never used for face identification.",
    camOffText: "Camera is off",
    startCamBtn: "Start Camera",
    stopCamBtn: "Stop Camera",
    demoVideoBtn: "Run Demo Check",
    videoReady: "Video AI is in DEMO MODE (no external vision service connected).",
    // Links
    linkTitle: "Suspicious Link Safety Checker",
    linkSub: "Inspect a URL locally before tapping or sharing it.",
    testSafeLink: "Test Safe URL",
    testRiskyLink: "Test Phishing Pattern",
    testPunyLink: "Test Lookalike Domain",
    analyzeUrlBtn: "Check Link",
    linkDisclaimer:
      "Results come from real client-side URL syntax checks. External real-time threat-intelligence blacklists are not connected (Demo scope).",
    linkInvalid: "Invalid URL format. Please enter a complete web address such as https://example.com.",
    // Moderation
    modTitle: "Social Content Moderation",
    modSub: "Scan a draft for accidental private info leaks, spam, or harmful wording.",
    modSampleClean: "Safe Post",
    modSampleLeak: "PII Leak + Spam",
    modPlaceholder: "Paste a social media post, comment, or message to inspect...",
    checkContentBtn: "Analyze Content",
    modSafeTitle: "No local flags detected",
    modSafeText:
      "Local rules found no obvious phone numbers, emails, card-like IDs, spam phrases, or flagged words. Contextual AI moderation is in Demo mode.",
    // Admin
    adminGateTitle: "Secure Admin Authentication",
    adminGateSub: "Server-verified passcode authentication with zero exposed secrets.",
    adminSecurityNote:
      "No default password or API key is stored in the frontend. The server verifies passcodes using salted scrypt hashing and rate-limits failed attempts.",
    adminSetupLabel: "Create the initial Admin passcode (minimum 8 characters):",
    adminLoginLabel: "Enter your Admin passcode:",
    adminSetupBtn: "Set & Unlock",
    adminLoginBtn: "Sign In",
    adminDashTitle: "ASURA Admin Control Center",
    adminDashSub: "Server status, enforced privacy policies, and ephemeral session audit log.",
    lockSessionBtn: "Sign Out & Lock",
    policyTitle: "Enforced privacy policies",
    polFace: "Face / identity recognition block",
    polPii: "Zero unnecessary PII collection",
    polKeys: "Client-side API key exposure",
    polStore: "Server-side prompt retention (store: false)",
    serviceMatrixTitle: "Live vs. Demo transparency",
    auditLogTitle: "Session audit log (in-memory only)",
    clearLogsBtn: "Clear Logs",
    auditEmpty: "No events recorded in this session.",
    // Mobile
    mHome: "Home",
    mChat: "Chat",
    mOcr: "OCR",
    mLinks: "Safety",
    mMore: "More",
    moreTitle: "More Modules",
    closeLabel: "Close",
    gpsTitle: "GPS Intelligence",
    gpsSub: "Verified real-time device geolocation, interactive map, consent-based sharing, and opt-in history.",
    gpsPrivacyNote:
      "Location is read ONLY after you tap a button and grant browser permission. Coordinates are never faked, never used to train AI, and never tracked secretly. Not for emergency services.",
    gpsGetBtn: "Get My Live Location",
    gpsGettingBtn: "Requesting GPS...",
    gpsWatchStartBtn: "Start Live Tracking",
    gpsWatchStopBtn: "Stop Tracking",
    gpsNoFixTitle: "No verified GPS fix yet",
    gpsNoFixSub: "Tap \"Get My Live Location\" and allow browser permission to display your real coordinates.",
    gpsLat: "Latitude",
    gpsLng: "Longitude",
    gpsAcc: "Accuracy",
    gpsTime: "Timestamp",
    gpsShareTitle: "Consent-Based Live Sharing",
    gpsShareSub: "Generate a temporary unguessable link. Stop sharing anytime to revoke access immediately.",
    gpsShareConsent: "I consent to share my live GPS coordinates with anyone who has this link until I stop or it expires.",
    gpsShareCreateBtn: "Create Share Link",
    gpsShareStopBtn: "Stop Sharing Now",
    gpsCopyLinkBtn: "Copy Link",
    gpsCopied: "Copied!",
    gpsHistoryTitle: "Opt-In Location History (This Device Only)",
    gpsHistoryToggle: "Save GPS fixes to local history on this device",
    gpsHistoryClearBtn: "Clear History",
    gpsHistoryEmpty: "History is empty. Enable the toggle above to record new verified GPS readings locally.",
    gpsViewerTitle: "View Shared Location Link",
    gpsViewerSub: "Paste a live ASURA GPS share link or ID to inspect a consented shared position.",
    gpsOpenViewerBtn: "Open Shared View",
    gpsTabOwn: "My GPS",
    gpsTabViewer: "Shared View",
    gpsTabApprox: "Approximate Intel",
    approxTitle: "Approximate Location Intelligence",
    approxSub:
      "Validate Indian mobile numbers, explore public telecom circle allocation, and check approximate IP regions with honest confidence scores.",
    approxCharter:
      "Never fabricates live GPS coordinates or secretly collects another person's IP. Public prefix lookups send ONLY the first 4 digits (never the full 10-digit number).",
    approxPhoneTitle: "Indian Mobile Number & Public Telecom Circle",
    approxPhoneSub:
      "Validates DoT numbering format locally and optionally checks public historical allocation for the 4-digit prefix block only.",
    approxPhonePlaceholder: "e.g. +91 98100 00000",
    approxPhoneCheckBtn: "Validate & Lookup",
    approxPhonePublicToggle: "Check public 4-digit prefix allocation (last 6 digits stay private)",
    approxCheckingBtn: "Checking...",
    approxIpTitle: "Approximate IP Geolocation (Lawful Use)",
    approxIpSub:
      "Look up a public IPv4/IPv6 address you own or are lawfully authorized to inspect. Private/local IPs are blocked.",
    approxIpPlaceholder: "e.g. 8.8.8.8 or 2401:4900::",
    approxIpConsent:
      "I confirm I own this IP address or have lawful authorization to look it up, and I understand IP results are approximate ISP routing regions.",
    approxIpLookupBtn: "Lookup IP Region",
    approxMyIpBtn: "Check My Public IP",
    approxCirclesTitle: "Browse India's 22 Official DoT Telecom Circles",
    approxCirclesSub: "Tap any licensed service area to preview its approximate coverage region on the map.",
    approxDistinctionTitle: "Data Reality Check: Allocation vs. IP vs. Live GPS",
    approxHistLabel: "Historical Allocation",
    approxHistDesc: "Original DoT circle/operator block. Because of MNP, it is NOT current location.",
    approxIpEstLabel: "IP Network Estimate",
    approxIpEstDesc: "Approximate city/region of an ISP hub, carrier gateway, or VPN exit node.",
    approxLiveGpsLabel: "Verified Device GPS",
    approxLiveGpsDesc: "Real browser coordinates obtained only after explicit user permission.",
    approxConfidence: "Confidence Score",
    approxDataSource: "Data Source",
    approxClearRegionBtn: "Clear Map Region",
    approxNotGpsBadge: "APPROXIMATE REGION — NOT LIVE GPS",
    approxMapHintTitle: "No approximate region selected",
    approxMapHintSub: "Validate a number, look up a lawfully obtained IP, or pick a telecom circle below.",
    netTitle: "Advanced Network Intelligence",
    netSub:
      "Analyze public IPs and domains using real geolocation, VPN/proxy, Shodan InternetDB, RIPEstat, DNS, TLS, and RDAP lookups.",
    netCharter:
      "Uses real public APIs only—no simulated LIVE results. Private/local IPs are blocked, targets are never logged, and approximate IP regions are never claimed as device GPS.",
    netTabIp: "Public IP Analysis",
    netTabDomain: "Domain & DNS Intel",
    netIpPlaceholder: "Enter public IPv4 or IPv6 (e.g. 8.8.8.8 or 1.1.1.1)",
    netDomainPlaceholder: "Enter public domain (e.g. google.com or nic.in)",
    netConsent:
      "I confirm I own this IP/domain or have lawful authorization to inspect its public network records.",
    netAnalyzeBtn: "Run Live Analysis",
    netAnalyzingBtn: "Querying live APIs...",
    netMyIpBtn: "Analyze My Public IP",
    netSampleBtn: "Try 1.1.1.1",
    netConfidence: "Data Confidence",
    netRiskScore: "Security Risk Score",
    netSourcesTitle: "Live API Sources & Status",
  },
  hi: {
    brandTag: "गोपनीयता-प्रथम एआई",
    navHome: "होम",
    navAssistant: "पर्सनल असिस्टेंट",
    navChat: "एआई चैट असिस्टेंट",
    navOcr: "इमेज और OCR",
    navVoiceVideo: "वॉइस और वीडियो",
    navLinks: "लिंक सुरक्षा जांच",
    navMod: "कंटेंट मॉडरेशन",
    navGps: "GPS इंटेलिजेंस",
    navNetwork: "नेटवर्क इंटेलिजेंस",
    navAdmin: "एडमिन डैशबोर्ड",
    zeroDataNote: "कोई व्यक्तिगत डेटा एकत्र नहीं",
    noFaceIdNote: "चेहरा पहचान बंद",
    chatUnverifiedTop: "चैट: डेमो (असत्यापित)",
    chatLiveTop: "चैट: लाइव Gemini",
    heroTitle: "ASURA AI में आपका स्वागत है",
    heroDesc:
      "एक सरल और गोपनीयता-प्रथम सुरक्षा कार्यक्षेत्र। किसी भी भाषा में Gemini से चैट करें, संदिग्ध लिंक जांचें, पोस्ट स्कैन करें और स्थानीय रूप से मीडिया देखें—स्पष्ट लाइव बनाम डेमो लेबल के साथ।",
    heroOpenChat: "एआई चैट खोलें",
    heroCheckLink: "लिंक जांचें",
    heroMeta: "एंड्रॉइड व डेस्कटॉप · हिंदी और अंग्रेजी · लोकल-फर्स्ट गोपनीयता",
    charterTitle: "गोपनीयता और पारदर्शिता नियम",
    charterText:
      "हम अनावश्यक व्यक्तिगत डेटा एकत्र नहीं करते। फोटो या वीडियो से किसी व्यक्ति की पहचान नहीं की जाती। फ्रंटएंड में कोई पासवर्ड या API कुंजी नहीं है। 'डेमो' लेबल वाली सुविधाएं स्थानीय रूप से सिम्युलेटेड हैं।",
    mod1Title: "1. एआई चैट असिस्टेंट",
    mod1Desc:
      "हिंदी, अंग्रेजी और अन्य सभी प्रमुख भाषाओं में सुरक्षित सर्वर एकीकरण के साथ Gemini चैट (वर्तमान सेशन याद रखता है)।",
    mod2Title: "2. इमेज विश्लेषण और OCR",
    mod2Desc:
      "ब्राउज़र में तस्वीर की वास्तविक जानकारी देखें और डेमो OCR टेक्स्ट जांचें। चेहरा पहचान स्थायी रूप से बंद है।",
    mod3Title: "3. वॉइस और वीडियो असिस्टेंट",
    mod3Desc:
      "ब्राउज़र के नेटिव स्पीच टूल और निजी ऑन-डिवाइस कैमरा प्रीव्यू (डेमो उत्तरों के साथ)।",
    mod4Title: "4. संदिग्ध लिंक सुरक्षा जांच",
    mod4Desc:
      "HTTPS, IP पता, नकली डोमेन, शॉर्टनर और फ़िशिंग शब्दों के लिए लिंक को डिवाइस पर ही जांचें।",
    mod5Title: "5. सोशल कंटेंट मॉडरेशन",
    mod5Desc:
      "पोस्ट करने से पहले फोन नंबर, ईमेल लीक, कार्ड जैसे नंबर, स्पैम और आपत्तिजनक शब्दों की जांच करें।",
    mod6Title: "6. सुरक्षित एडमिन डैशबोर्ड",
    mod6Desc:
      "सर्वर-सत्यापित पासकोड सुरक्षा, रेट लिमिटिंग, लाइव स्थिति और अस्थायी ऑडिट लॉग।",
    mod7Title: "7. GPS इंटेलिजेंस",
    mod7Desc:
      "ब्राउज़र अनुमति से लाइव GPS, सहमति-आधारित शेयर लिंक, भारतीय टेलीकॉम सर्किल और अनुमानित IP क्षेत्र।",
    mod8Title: "8. नेटवर्क इंटेलिजेंस",
    mod8Desc:
      "वास्तविक सार्वजनिक IP, ISP/ASN, VPN/प्रॉक्सी, थ्रेट डेटाबेस, DNS, TLS और RDAP सुरक्षा विश्लेषण।",
    mod9Title: "9. पर्सनल वॉइस असिस्टेंट",
    mod9Desc:
      "नॉर्मल मोड और ओरिजिनल फॉर्म के साथ हिंदी/अंग्रेजी वॉइस असिस्टेंट, मालिक PIN सुरक्षा, आत्म-सुरक्षा मोड और एंड्रॉइड तैयारी।",
    openModule: "खोलें",
    // Chat
    chatTitle: "एआई चैट असिस्टेंट",
    chatSub: "हिंदी, अंग्रेजी या किसी भी प्रमुख भाषा में पूछें। यह सेशन संदर्भ याद रखता है।",
    testLiveBtn: "लाइव API जांचें",
    testingLiveBtn: "जांच हो रही है...",
    newChatBtn: "नई चैट",
    chatDemoStatus: "डेमो मोड — असत्यापित",
    chatLiveStatusPrefix: "लाइव मोड",
    chatNoticeUnverified:
      "असत्यापित डेमो स्थिति: लाइव मोड दिखाने से पहले संदेश भेजें या 'लाइव API जांचें' दबाकर वास्तविक Gemini उत्तर सत्यापित करें।",
    chatNoticeLivePrefix:
      "सर्वर-साइड एकीकरण के माध्यम से Gemini से जुड़ा है। बातचीत केवल इस सेशन तक सीमित रहती है।",
    chatWelcome:
      "नमस्ते! मैं ASURA AI हूँ। हिंदी, अंग्रेजी या किसी भी भाषा में संदेश लिखें—या लाइव कनेक्शन जांचने के लिए 'लाइव API जांचें' पर क्लिक करें।",
    chatChip1: "ASURA AI क्या कर सकता है?",
    chatChip1Prompt: "ASURA AI सरल शब्दों में मेरी क्या मदद कर सकता है?",
    chatChip2: "ऑनलाइन धोखाधड़ी से कैसे बचें?",
    chatChip2Prompt: "ऑनलाइन धोखाधड़ी और नकली लिंक से कैसे बचें? सरल शब्दों में बताएं।",
    chatChip3: "Français (बहुभाषी)",
    chatChip3Prompt: "Explique la cybersécurité en français simplement.",
    chatPlaceholder: "हिंदी, English या किसी भी भाषा में लिखें...",
    sendBtn: "भेजें",
    chatThinking: "Gemini सोच रहा है...",
    chatFallbackBtn: "ऑफ़लाइन डेमो उत्तर देखें",
    // OCR
    ocrTitle: "इमेज विश्लेषण और OCR",
    ocrSub: "इमेज मेटाडेटा लोकल जांचें और सिम्युलेटेड टेक्स्ट एक्सट्रैक्शन देखें।",
    faceLockTitle: "गोपनीयता सुरक्षा सक्रिय",
    faceLockText:
      "ASURA AI तस्वीरों से किसी निजी व्यक्ति की पहचान कभी नहीं करता। चेहरा पहचान (Facial Recognition) स्थायी रूप से बंद है।",
    uploadHint: "PNG, JPG या WebP इमेज चुनें (यह 100% आपके डिवाइस पर रहती है)",
    chooseImgBtn: "इमेज चुनें",
    runOcrBtn: "डेमो OCR स्कैन चलाएं",
    clearBtn: "साफ़ करें",
    ocrOutputTitle: "मेटाडेटा और डेमो OCR परिणाम",
    ocrWaiting: "इमेज की प्रतीक्षा है...",
    // Voice & Video
    voiceTitle: "वॉइस असिस्टेंट",
    voiceSub: "ब्राउज़र Web Speech API और डेमो एआई उत्तर।",
    voiceNote:
      "आवाज़ पहचान और ऑडियो ब्राउज़र में स्थानीय रूप से चलते हैं (HTTPS आवश्यक)। उत्तर डेमो मोड में हैं।",
    startMicBtn: "सुनना शुरू करें",
    listeningBtn: "सुन रहा है... रोकें",
    demoVoiceBtn: "डेमो प्रश्न चलाएं",
    stopAudioBtn: "ऑडियो रोकें",
    voiceReady: "तैयार। 'सुनना शुरू करें' या 'डेमो प्रश्न चलाएं' दबाएं।",
    videoTitle: "वीडियो असिस्टेंट",
    videoSub: "निजी लोकल कैमरा प्रीव्यू और सिम्युलेटेड दृश्य जांच।",
    videoPrivacy:
      "वीडियो केवल आपके डिवाइस की मेमोरी में रहता है। कभी रिकॉर्ड या अपलोड नहीं होता, और कोई चेहरा पहचान नहीं होती।",
    camOffText: "कैमरा बंद है",
    startCamBtn: "कैमरा शुरू करें",
    stopCamBtn: "कैमरा बंद करें",
    demoVideoBtn: "डेमो जांच चलाएं",
    videoReady: "वीडियो AI अभी डेमो मोड में है (कोई बाहरी विज़न सर्वर जुड़ा नहीं है)।",
    // Links
    linkTitle: "संदिग्ध लिंक सुरक्षा जांच",
    linkSub: "क्लिक या शेयर करने से पहले किसी भी URL की लोकल जांच करें।",
    testSafeLink: "सुरक्षित लिंक टेस्ट",
    testRiskyLink: "फ़िशिंग पैटर्न टेस्ट",
    testPunyLink: "नकली डोमेन टेस्ट",
    analyzeUrlBtn: "लिंक जांचें",
    linkDisclaimer:
      "परिणाम वास्तविक क्लाइंट-साइड URL सिंटैक्स जांच पर आधारित हैं। बाहरी लाइव ब्लैकलिस्ट फ़ीड अभी जुड़ी नहीं है (डेमो)।",
    linkInvalid: "अमान्य URL प्रारूप। कृपया पूरा पता दर्ज करें, जैसे https://example.com",
    // Moderation
    modTitle: "सोशल कंटेंट मॉडरेशन",
    modSub: "पोस्ट करने से पहले निजी जानकारी लीक, स्पैम या आपत्तिजनक शब्दों की जांच करें।",
    modSampleClean: "सुरक्षित पोस्ट",
    modSampleLeak: "निजी डेटा लीक + स्पैम",
    modPlaceholder: "जांचने के लिए कोई पोस्ट, टिप्पणी या संदेश यहाँ पेस्ट करें...",
    checkContentBtn: "कंटेंट जांचें",
    modSafeTitle: "कोई स्थानीय चेतावनी नहीं मिली",
    modSafeText:
      "स्थानीय नियमों में कोई फोन नंबर, ईमेल, कार्ड जैसा नंबर, स्पैम या आपत्तिजनक शब्द नहीं मिला। संदर्भ-आधारित AI मॉडरेशन डेमो मोड में है।",
    // Admin
    adminGateTitle: "सुरक्षित एडमिन लॉगिन",
    adminGateSub: "सर्वर-सत्यापित पासकोड सुरक्षा—बिना किसी उजागर सीक्रेट के।",
    adminSecurityNote:
      "फ्रंटएंड में कोई डिफ़ॉल्ट पासवर्ड या API कुंजी नहीं है। सर्वर पासकोड को सॉल्टेड scrypt हैशिंग से सत्यापित करता है।",
    adminSetupLabel: "प्रारंभिक एडमिन पासकोड बनाएं (न्यूनतम 8 अक्षर):",
    adminLoginLabel: "अपना एडमिन पासकोड दर्ज करें:",
    adminSetupBtn: "सेट और अनलॉक करें",
    adminLoginBtn: "साइन इन करें",
    adminDashTitle: "ASURA एडमिन नियंत्रण केंद्र",
    adminDashSub: "सर्वर स्थिति, गोपनीयता नीतियां और अस्थायी ऑडिट लॉग।",
    lockSessionBtn: "साइन आउट और लॉक करें",
    policyTitle: "सक्रिय गोपनीयता नीतियां",
    polFace: "चेहरा / व्यक्ति पहचान अवरोध",
    polPii: "शून्य अनावश्यक व्यक्तिगत डेटा संग्रह",
    polKeys: "क्लाइंट-साइड API कुंजी जोखिम",
    polStore: "सर्वर प्रॉम्प्ट संग्रहण (store: false)",
    serviceMatrixTitle: "लाइव बनाम डेमो पारदर्शिता",
    auditLogTitle: "सेशन ऑडिट लॉग (केवल मेमोरी में)",
    clearLogsBtn: "लॉग साफ़ करें",
    auditEmpty: "इस सेशन में कोई गतिविधि दर्ज नहीं है।",
    // Mobile
    mHome: "होम",
    mChat: "चैट",
    mOcr: "OCR",
    mLinks: "सुरक्षा",
    mMore: "अधिक",
    moreTitle: "अन्य मॉड्यूल",
    closeLabel: "बंद करें",
    gpsTitle: "GPS इंटेलिजेंस",
    gpsSub: "ब्राउज़र की अनुमति से सत्यापित लाइव लोकेशन, इंटरैक्टिव मैप, सहमति-आधारित शेयरिंग और वैकल्पिक हिस्ट्री।",
    gpsPrivacyNote:
      "लोकेशन केवल आपके बटन दबाने और ब्राउज़र अनुमति देने पर ही पढ़ी जाती है। कोई नकली GPS डेटा नहीं, AI प्रशिक्षण नहीं, और कोई गुप्त ट्रैकिंग नहीं। आपातकालीन सेवाओं के लिए नहीं।",
    gpsGetBtn: "मेरी लाइव लोकेशन पाएं",
    gpsGettingBtn: "GPS प्राप्त हो रहा है...",
    gpsWatchStartBtn: "लाइव ट्रैकिंग शुरू करें",
    gpsWatchStopBtn: "ट्रैकिंग रोकें",
    gpsNoFixTitle: "अभी कोई सत्यापित GPS लोकेशन नहीं है",
    gpsNoFixSub: "अपनी वास्तविक लोकेशन देखने के लिए \"मेरी लाइव लोकेशन पाएं\" दबाएं और अनुमति दें।",
    gpsLat: "अक्षांश (Lat)",
    gpsLng: "देशांतर (Lng)",
    gpsAcc: "सटीकता",
    gpsTime: "समय",
    gpsShareTitle: "सहमति-आधारित लाइव शेयरिंग",
    gpsShareSub: "एक अस्थायी सुरक्षित लिंक बनाएं। इसे कभी भी बंद कर तुरंत एक्सेस रद्द करें।",
    gpsShareConsent: "मैं सहमति देता/देती हूँ कि यह लिंक रखने वाले लोग मेरी लाइव लोकेशन तब तक देख सकते हैं जब तक मैं इसे रोक न दूँ या यह समाप्त न हो जाए।",
    gpsShareCreateBtn: "शेयर लिंक बनाएं",
    gpsShareStopBtn: "अभी शेयरिंग रोकें",
    gpsCopyLinkBtn: "लिंक कॉपी करें",
    gpsCopied: "कॉपी हो गया!",
    gpsHistoryTitle: "वैकल्पिक लोकेशन हिस्ट्री (केवल इस डिवाइस पर)",
    gpsHistoryToggle: "नए सत्यापित GPS रीडिंग इस डिवाइस पर सेव करें",
    gpsHistoryClearBtn: "हिस्ट्री साफ़ करें",
    gpsHistoryEmpty: "हिस्ट्री खाली है। लोकल रीडिंग सेव करने के लिए ऊपर का टॉगल चालू करें।",
    gpsViewerTitle: "शेयर की गई लोकेशन देखें",
    gpsViewerSub: "सहमति-आधारित लाइव लोकेशन देखने के लिए ASURA GPS शेयर लिंक या ID पेस्ट करें।",
    gpsOpenViewerBtn: "शेयर व्यू खोलें",
    gpsTabOwn: "मेरा GPS",
    gpsTabViewer: "शेयर व्यू",
    gpsTabApprox: "अनुमानित इंटेल",
    approxTitle: "अनुमानित लोकेशन इंटेलिजेंस",
    approxSub:
      "भारतीय मोबाइल नंबर सत्यापित करें, सार्वजनिक टेलीकॉम सर्किल आवंटन देखें, और स्पष्ट विश्वसनीयता स्कोर के साथ अनुमानित IP क्षेत्र जांचें।",
    approxCharter:
      "कभी भी नकली लाइव GPS निर्देशांक नहीं बनाता और किसी अन्य व्यक्ति का IP गुप्त रूप से एकत्र नहीं करता। सार्वजनिक प्रीफ़िक्स जांच केवल पहले 4 अंक भेजती है (पूरा नंबर कभी नहीं)।",
    approxPhoneTitle: "भारतीय मोबाइल नंबर और टेलीकॉम सर्किल",
    approxPhoneSub:
      "स्थानीय रूप से DoT प्रारूप जांचता है और वैकल्पिक रूप से केवल 4-अंकों के सार्वजनिक प्रीफ़िक्स का ऐतिहासिक आवंटन खोजता है।",
    approxPhonePlaceholder: "उदा. +91 98100 00000",
    approxPhoneCheckBtn: "जांचें और खोजें",
    approxPhonePublicToggle: "4-अंकों के सार्वजनिक प्रीफ़िक्स आवंटन की जांच करें (अंतिम 6 अंक निजी रहते हैं)",
    approxCheckingBtn: "जांच हो रही है...",
    approxIpTitle: "अनुमानित IP जियोलोकेशन (वैध उपयोग)",
    approxIpSub:
      "केवल वही सार्वजनिक IPv4/IPv6 पता जांचें जो आपका हो या जिसकी वैध अनुमति हो। निजी/लोकल IP अवरुद्ध रहते हैं।",
    approxIpPlaceholder: "उदा. 8.8.8.8 या 2401:4900::",
    approxIpConsent:
      "मैं पुष्टि करता/करती हूँ कि यह IP मेरा है या मेरे पास वैध अनुमति है, और मैं समझता/समझती हूँ कि परिणाम केवल अनुमानित ISP क्षेत्र हैं।",
    approxIpLookupBtn: "IP क्षेत्र जांचें",
    approxMyIpBtn: "मेरा सार्वजनिक IP जांचें",
    approxCirclesTitle: "भारत के 22 आधिकारिक DoT टेलीकॉम सर्किल",
    approxCirclesSub: "मैप पर अनुमानित कवरेज क्षेत्र देखने के लिए किसी भी सर्किल को चुनें।",
    approxDistinctionTitle: "डेटा अंतर: ऐतिहासिक आवंटन बनाम IP बनाम लाइव GPS",
    approxHistLabel: "ऐतिहासिक आवंटन",
    approxHistDesc: "मूल DoT सर्किल/ऑपरेटर ब्लॉक। MNP के कारण यह वर्तमान लोकेशन नहीं है।",
    approxIpEstLabel: "IP नेटवर्क अनुमान",
    approxIpEstDesc: "ISP हब, मोबाइल गेटवे या VPN सर्वर का अनुमानित शहर/राज्य।",
    approxLiveGpsLabel: "सत्यापित डिवाइस GPS",
    approxLiveGpsDesc: "उपयोगकर्ता की स्पष्ट अनुमति से प्राप्त वास्तविक ब्राउज़र निर्देशांक।",
    approxConfidence: "विश्वसनीयता स्कोर",
    approxDataSource: "डेटा स्रोत",
    approxClearRegionBtn: "मैप क्षेत्र हटाएं",
    approxNotGpsBadge: "अनुमानित क्षेत्र — लाइव GPS नहीं",
    approxMapHintTitle: "कोई अनुमानित क्षेत्र चुना नहीं गया",
    approxMapHintSub: "नंबर जांचें, वैध IP खोजें, या नीचे से कोई टेलीकॉम सर्किल चुनें।",
    netTitle: "एडवांस नेटवर्क इंटेलिजेंस",
    netSub:
      "वास्तविक जियोलोकेशन, VPN/प्रॉक्सी, Shodan InternetDB, RIPEstat, DNS, TLS और RDAP से सार्वजनिक IP व डोमेन का विश्लेषण करें।",
    netCharter:
      "केवल वास्तविक सार्वजनिक API का उपयोग—कोई नकली लाइव परिणाम नहीं। निजी/लोकल IP अवरुद्ध हैं और अनुमानित IP क्षेत्र कभी भी लाइव GPS नहीं माना जाता।",
    netTabIp: "सार्वजनिक IP विश्लेषण",
    netTabDomain: "डोमेन और DNS इंटेल",
    netIpPlaceholder: "सार्वजनिक IPv4 या IPv6 दर्ज करें (उदा. 8.8.8.8 या 1.1.1.1)",
    netDomainPlaceholder: "सार्वजनिक डोमेन दर्ज करें (उदा. google.com या nic.in)",
    netConsent:
      "मैं पुष्टि करता/करती हूँ कि यह IP/डोमेन मेरा है या मेरे पास इसके सार्वजनिक नेटवर्क रिकॉर्ड जांचने की वैध अनुमति है।",
    netAnalyzeBtn: "लाइव विश्लेषण चलाएं",
    netAnalyzingBtn: "लाइव API जांच हो रही है...",
    netMyIpBtn: "मेरा सार्वजनिक IP जांचें",
    netSampleBtn: "1.1.1.1 टेस्ट करें",
    netConfidence: "डेटा विश्वसनीयता",
    netRiskScore: "सुरक्षा जोखिम स्कोर",
    netSourcesTitle: "लाइव API स्रोत और स्थिति",
  },
};
