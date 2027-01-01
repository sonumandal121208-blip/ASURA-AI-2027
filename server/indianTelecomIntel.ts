import { isTavilyConfigured, isBraveConfigured } from "./searchProviders.ts";

export type CircleCategory = "Metro" | "A" | "B" | "C";

export interface IndianTelecomCircle {
  id: string;
  name: string;
  nameHi: string;
  category: CircleCategory;
  statesCovered: string;
  statesCoveredHi: string;
  approxCenter: { lat: number; lng: number };
  approxRadiusMeters: number;
  aliases: string[];
}

/**
 * Official 22 Department of Telecommunications (DoT) Licensed Service Areas (Telecom Circles).
 * Coordinates represent approximate geographic/hub centers solely to visualize circle-level
 * regions on a map — NEVER a subscriber's live or street-level location.
 */
export const INDIAN_TELECOM_CIRCLES: IndianTelecomCircle[] = [
  // Metro Circles (3)
  {
    id: "delhi",
    name: "Delhi (NCR)",
    nameHi: "दिल्ली (NCR)",
    category: "Metro",
    statesCovered: "Delhi, Ghaziabad, Noida, Gurugram, Faridabad",
    statesCoveredHi: "दिल्ली, गाजियाबाद, नोएडा, गुरुग्राम, फरीदाबाद",
    approxCenter: { lat: 28.6139, lng: 77.209 },
    approxRadiusMeters: 55_000,
    aliases: ["delhi", "new delhi", "ncr", "delhi ncr", "dl"],
  },
  {
    id: "mumbai",
    name: "Mumbai",
    nameHi: "मुंबई",
    category: "Metro",
    statesCovered: "Mumbai Metropolitan Region, Navi Mumbai, Thane",
    statesCoveredHi: "मुंबई महानगर क्षेत्र, नवी मुंबई, ठाणे",
    approxCenter: { lat: 19.076, lng: 72.8777 },
    approxRadiusMeters: 48_000,
    aliases: ["mumbai", "bombay", "navi mumbai", "thane metro"],
  },
  {
    id: "kolkata",
    name: "Kolkata",
    nameHi: "कोलकाता",
    category: "Metro",
    statesCovered: "Kolkata Metropolitan Area, Howrah",
    statesCoveredHi: "कोलकाता महानगर क्षेत्र, हावड़ा",
    approxCenter: { lat: 22.5726, lng: 88.3639 },
    approxRadiusMeters: 42_000,
    aliases: ["kolkata", "calcutta", "kolkata metro"],
  },
  // Category A Circles (4)
  {
    id: "maharashtra",
    name: "Maharashtra & Goa",
    nameHi: "महाराष्ट्र और गोवा",
    category: "A",
    statesCovered: "Maharashtra (excluding Mumbai) & Goa",
    statesCoveredHi: "महाराष्ट्र (मुंबई छोड़कर) और गोवा",
    approxCenter: { lat: 18.5204, lng: 73.8567 },
    approxRadiusMeters: 280_000,
    aliases: ["maharashtra", "goa", "maharashtra & goa", "mh", "pune", "nagpur"],
  },
  {
    id: "andhra-pradesh",
    name: "Andhra Pradesh & Telangana",
    nameHi: "आंध्र प्रदेश और तेलंगाना",
    category: "A",
    statesCovered: "Andhra Pradesh & Telangana",
    statesCoveredHi: "आंध्र प्रदेश और तेलंगाना",
    approxCenter: { lat: 16.5062, lng: 80.648 },
    approxRadiusMeters: 300_000,
    aliases: ["andhra pradesh", "telangana", "andhra", "hyderabad", "ap"],
  },
  {
    id: "gujarat",
    name: "Gujarat",
    nameHi: "गुजरात",
    category: "A",
    statesCovered: "Gujarat, Daman & Diu, Dadra & Nagar Haveli",
    statesCoveredHi: "गुजरात, दमन और दीव, दादरा और नगर हवेली",
    approxCenter: { lat: 22.2587, lng: 71.1924 },
    approxRadiusMeters: 250_000,
    aliases: ["gujarat", "ahmedabad", "surat", "gj"],
  },
  {
    id: "tamil-nadu",
    name: "Tamil Nadu (incl. Chennai)",
    nameHi: "तमिलनाडु (चेन्नई सहित)",
    category: "A",
    statesCovered: "Tamil Nadu, Chennai & Puducherry",
    statesCoveredHi: "तमिलनाडु, चेन्नई और पुडुचेरी",
    approxCenter: { lat: 11.1271, lng: 78.6569 },
    approxRadiusMeters: 260_000,
    aliases: ["tamil nadu", "tamilnadu", "chennai", "puducherry", "tn"],
  },
  // Category B Circles (8)
  {
    id: "karnataka",
    name: "Karnataka",
    nameHi: "कर्नाटक",
    category: "B",
    statesCovered: "Karnataka",
    statesCoveredHi: "कर्नाटक",
    approxCenter: { lat: 15.3173, lng: 75.7139 },
    approxRadiusMeters: 270_000,
    aliases: ["karnataka", "bengaluru", "bangalore", "ka"],
  },
  {
    id: "kerala",
    name: "Kerala",
    nameHi: "केरल",
    category: "B",
    statesCovered: "Kerala & Lakshadweep",
    statesCoveredHi: "केरल और लक्षद्वीप",
    approxCenter: { lat: 10.8505, lng: 76.2711 },
    approxRadiusMeters: 190_000,
    aliases: ["kerala", "kochi", "trivandrum", "kl"],
  },
  {
    id: "punjab",
    name: "Punjab",
    nameHi: "पंजाब",
    category: "B",
    statesCovered: "Punjab, Chandigarh & Panchkula",
    statesCoveredHi: "पंजाब, चंडीगढ़ और पंचकूला",
    approxCenter: { lat: 31.1471, lng: 75.3412 },
    approxRadiusMeters: 150_000,
    aliases: ["punjab", "chandigarh", "pb"],
  },
  {
    id: "rajasthan",
    name: "Rajasthan",
    nameHi: "राजस्थान",
    category: "B",
    statesCovered: "Rajasthan",
    statesCoveredHi: "राजस्थान",
    approxCenter: { lat: 27.0238, lng: 74.2179 },
    approxRadiusMeters: 310_000,
    aliases: ["rajasthan", "jaipur", "rj"],
  },
  {
    id: "madhya-pradesh",
    name: "Madhya Pradesh & Chhattisgarh",
    nameHi: "मध्य प्रदेश और छत्तीसगढ़",
    category: "B",
    statesCovered: "Madhya Pradesh & Chhattisgarh",
    statesCoveredHi: "मध्य प्रदेश और छत्तीसगढ़",
    approxCenter: { lat: 22.9734, lng: 78.6569 },
    approxRadiusMeters: 320_000,
    aliases: ["madhya pradesh", "chhattisgarh", "mp & cg", "mp", "bhopal", "indore"],
  },
  {
    id: "haryana",
    name: "Haryana",
    nameHi: "हरियाणा",
    category: "B",
    statesCovered: "Haryana (excluding NCR hubs)",
    statesCoveredHi: "हरियाणा (NCR क्षेत्र छोड़कर)",
    approxCenter: { lat: 29.0588, lng: 76.0856 },
    approxRadiusMeters: 145_000,
    aliases: ["haryana", "hr"],
  },
  {
    id: "up-east",
    name: "Uttar Pradesh (East)",
    nameHi: "उत्तर प्रदेश (पूर्व)",
    category: "B",
    statesCovered: "Eastern Uttar Pradesh (Lucknow, Varanasi, Prayagraj, Kanpur)",
    statesCoveredHi: "पूर्वी उत्तर प्रदेश (लखनऊ, वाराणसी, प्रयागराज, कानपुर)",
    approxCenter: { lat: 26.8467, lng: 81.9462 },
    approxRadiusMeters: 210_000,
    aliases: [
      "uttar pradesh (east)",
      "uttar pradesh east",
      "up east",
      "up (east)",
      "up-east",
      "upe",
    ],
  },
  {
    id: "up-west",
    name: "Uttar Pradesh (West) & Uttarakhand",
    nameHi: "उत्तर प्रदेश (पश्चिम) और उत्तराखंड",
    category: "B",
    statesCovered: "Western Uttar Pradesh & Uttarakhand",
    statesCoveredHi: "पश्चिमी उत्तर प्रदेश और उत्तराखंड",
    approxCenter: { lat: 29.1722, lng: 78.4912 },
    approxRadiusMeters: 205_000,
    aliases: [
      "uttar pradesh (west)",
      "uttar pradesh west",
      "up west",
      "up (west)",
      "up-west",
      "upw",
      "uttarakhand",
      "uttaranchal",
    ],
  },
  {
    id: "west-bengal",
    name: "West Bengal",
    nameHi: "पश्चिम बंगाल",
    category: "B",
    statesCovered: "West Bengal (excl. Kolkata), Sikkim, Andaman & Nicobar",
    statesCoveredHi: "पश्चिम बंगाल (कोलकाता छोड़कर), सिक्किम, अंडमान व निकोबार",
    approxCenter: { lat: 23.685, lng: 87.685 },
    approxRadiusMeters: 220_000,
    aliases: ["west bengal", "sikkim", "wb", "andaman"],
  },
  // Category C Circles (7)
  {
    id: "assam",
    name: "Assam",
    nameHi: "असम",
    category: "C",
    statesCovered: "Assam",
    statesCoveredHi: "असम",
    approxCenter: { lat: 26.2006, lng: 92.9376 },
    approxRadiusMeters: 185_000,
    aliases: ["assam", "guwahati"],
  },
  {
    id: "bihar",
    name: "Bihar & Jharkhand",
    nameHi: "बिहार और झारखंड",
    category: "C",
    statesCovered: "Bihar & Jharkhand",
    statesCoveredHi: "बिहार और झारखंड",
    approxCenter: { lat: 24.8, lng: 85.4 },
    approxRadiusMeters: 240_000,
    aliases: ["bihar", "jharkhand", "bihar & jharkhand", "patna", "ranchi"],
  },
  {
    id: "himachal-pradesh",
    name: "Himachal Pradesh",
    nameHi: "हिमाचल प्रदेश",
    category: "C",
    statesCovered: "Himachal Pradesh",
    statesCoveredHi: "हिमाचल प्रदेश",
    approxCenter: { lat: 31.1048, lng: 77.1734 },
    approxRadiusMeters: 130_000,
    aliases: ["himachal pradesh", "himachal", "shimla", "hp"],
  },
  {
    id: "jammu-kashmir",
    name: "Jammu & Kashmir (incl. Ladakh)",
    nameHi: "जम्मू और कश्मीर (लद्दाख सहित)",
    category: "C",
    statesCovered: "Jammu & Kashmir and Ladakh",
    statesCoveredHi: "जम्मू-कश्मीर और लद्दाख",
    approxCenter: { lat: 33.7782, lng: 76.5762 },
    approxRadiusMeters: 220_000,
    aliases: ["jammu & kashmir", "jammu and kashmir", "j&k", "kashmir", "ladakh", "jk"],
  },
  {
    id: "north-east",
    name: "North East",
    nameHi: "उत्तर पूर्व",
    category: "C",
    statesCovered: "Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland, Tripura",
    statesCoveredHi: "अरुणाचल प्रदेश, मणिपुर, मेघालय, मिजोरम, नागालैंड, त्रिपुरा",
    approxCenter: { lat: 25.467, lng: 93.8 },
    approxRadiusMeters: 240_000,
    aliases: [
      "north east",
      "northeast",
      "north-east",
      "meghalaya",
      "manipur",
      "mizoram",
      "nagaland",
      "tripura",
      "arunachal pradesh",
    ],
  },
  {
    id: "odisha",
    name: "Odisha",
    nameHi: "ओडिशा",
    category: "C",
    statesCovered: "Odisha",
    statesCoveredHi: "ओडिशा",
    approxCenter: { lat: 20.9517, lng: 85.0985 },
    approxRadiusMeters: 220_000,
    aliases: ["odisha", "orissa", "bhubaneswar", "od"],
  },
];

const KNOWN_OPERATORS: Array<{ canonical: string; patterns: RegExp[] }> = [
  { canonical: "Bharti Airtel", patterns: [/\bairtel\b/i, /\bbharti\b/i] },
  {
    canonical: "Vodafone Idea (Vi)",
    patterns: [/\bvodafone\b/i, /\bidea cellular\b/i, /\bvodafone idea\b/i, /\bidea\b/i],
  },
  { canonical: "Reliance Jio", patterns: [/\bjio\b/i, /\breliance jio\b/i] },
  { canonical: "BSNL", patterns: [/\bbsnl\b/i, /\bcellone\b/i] },
  { canonical: "MTNL", patterns: [/\bmtnl\b/i, /\bdolphin\b/i] },
  { canonical: "Aircel (historical / defunct)", patterns: [/\baircel\b/i] },
  { canonical: "Tata Docomo / TTSL (historical)", patterns: [/\btata docomo\b/i, /\bttsl\b/i, /\btata teleservices\b/i] },
  { canonical: "Reliance Communications (historical)", patterns: [/\brcom\b/i, /\breliance communications\b/i, /\breliance gsm\b/i] },
  { canonical: "Telenor / Uninor (historical)", patterns: [/\buninor\b/i, /\btelenor\b/i] },
];

export interface IndianNumberValidation {
  valid: boolean;
  reason?: string;
  reasonHi?: string;
  category:
    | "indian_mobile"
    | "toll_free"
    | "emergency_or_short"
    | "landline_or_other"
    | "invalid_format";
  normalizedE164?: string;
  national10?: string;
  maskedDisplay?: string;
  prefix4?: string;
  seriesDigit?: string;
  seriesNote?: string;
  seriesNoteHi?: string;
  looksLikePlaceholder?: boolean;
}

export function validateIndianMobileNumber(raw: string): IndianNumberValidation {
  if (typeof raw !== "string" || !raw.trim()) {
    return {
      valid: false,
      category: "invalid_format",
      reason: "Please enter an Indian mobile number (e.g. +91 98100 00000 or 9810000000).",
      reasonHi: "कृपया एक भारतीय मोबाइल नंबर दर्ज करें (जैसे +91 98100 00000 या 9810000000)।",
    };
  }

  const trimmed = raw.trim();
  // Reject alphabetic or clearly unexpected characters
  if (/[^0-9+\s().-]/.test(trimmed)) {
    return {
      valid: false,
      category: "invalid_format",
      reason: "Phone number contains invalid characters. Use digits and optional +91 prefix only.",
      reasonHi: "नंबर में अमान्य अक्षर हैं। केवल अंक और वैकल्पिक +91 का उपयोग करें।",
    };
  }

  const digits = trimmed.replace(/\D/g, "");

  // Check emergency / short codes
  if (digits.length >= 3 && digits.length <= 5) {
    return {
      valid: false,
      category: "emergency_or_short",
      reason: "Short or emergency service code detected, not a 10-digit Indian mobile number.",
      reasonHi: "यह शॉर्ट कोड या आपातकालीन सेवा नंबर है, 10-अंकों का मोबाइल नंबर नहीं।",
    };
  }

  // Check Indian toll-free numbers
  if (/^(1800|1860)\d{6,7}$/.test(digits)) {
    return {
      valid: false,
      category: "toll_free",
      reason: "Toll-free service number (1800/1860) detected, not a mobile subscriber number.",
      reasonHi: "यह टोल-फ्री सेवा नंबर (1800/1860) है, मोबाइल सब्सक्राइबर नंबर नहीं।",
    };
  }

  let national10 = digits;
  if (digits.length === 12 && digits.startsWith("91")) {
    national10 = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    national10 = digits.slice(1);
  } else if (digits.length === 13 && digits.startsWith("091")) {
    national10 = digits.slice(3);
  } else if (digits.length === 14 && digits.startsWith("0091")) {
    national10 = digits.slice(4);
  }

  if (national10.length !== 10) {
    return {
      valid: false,
      category: "invalid_format",
      reason: `Expected 10 national digits after optional +91/0 prefix (received ${national10.length}).`,
      reasonHi: `वैकल्पिक +91/0 के बाद ठीक 10 अंक होने चाहिए (${national10.length} अंक मिले)।`,
    };
  }

  const first = national10[0];
  if (!["6", "7", "8", "9"].includes(first)) {
    return {
      valid: false,
      category: "landline_or_other",
      reason:
        "Indian mobile numbers under DoT rules start with 6, 7, 8, or 9. Numbers starting with 0–5 are landline/special ranges.",
      reasonHi:
        "DoT नियमों के अनुसार भारतीय मोबाइल नंबर 6, 7, 8 या 9 से शुरू होते हैं। 0–5 से शुरू होने वाले नंबर लैंडलाइन या विशेष श्रेणी के हैं।",
    };
  }

  const seriesMeta: Record<string, { en: string; hi: string }> = {
    "9": {
      en: "Original GSM/mobile allocation series (widely assigned since the 1990s/2000s).",
      hi: "प्रारंभिक मोबाइल आवंटन श्रृंखला (1990/2000 के दशक से व्यापक रूप से आवंटित)।",
    },
    "8": {
      en: "Secondary mobile expansion series allocated by DoT as demand grew.",
      hi: "बढ़ती मांग के साथ DoT द्वारा आवंटित द्वितीयक मोबाइल श्रृंखला।",
    },
    "7": {
      en: "Later mobile expansion series under DoT's National Numbering Plan.",
      hi: "DoT की राष्ट्रीय नंबरिंग योजना के तहत बाद की मोबाइल विस्तार श्रृंखला।",
    },
    "6": {
      en: "Newer mobile allocation series repurposed by DoT for 4G/5G expansion.",
      hi: "4G/5G विस्तार के लिए DoT द्वारा पुनः आवंटित नई मोबाइल श्रृंखला।",
    },
  };

  const looksLikePlaceholder =
    /^(\d)\1{9}$/.test(national10) ||
    national10 === "9876543210" ||
    national10 === "9999999999" ||
    national10 === "9123456789";

  return {
    valid: true,
    category: "indian_mobile",
    normalizedE164: `+91${national10}`,
    national10,
    maskedDisplay: `+91 ${national10.slice(0, 2)}XXX XXX${national10.slice(8)}`,
    prefix4: national10.slice(0, 4),
    seriesDigit: first,
    seriesNote: seriesMeta[first].en,
    seriesNoteHi: seriesMeta[first].hi,
    looksLikePlaceholder,
  };
}

export interface TelecomCitation {
  title: string;
  url: string;
  snippet: string;
  provider: "tavily" | "brave";
}

export interface TelecomAllocationLookupResult {
  validation: IndianNumberValidation;
  lookupPerformed: boolean;
  privacyNote: string;
  privacyNoteHi: string;
  allocationStatus: "matched" | "inconclusive" | "not_requested" | "provider_unavailable" | "invalid_number";
  originalCircle: IndianTelecomCircle | null;
  originalOperators: string[];
  dataKind: "historical_original_allocation";
  confidenceScore: number; // 0..70 max — never higher due to nationwide MNP
  confidenceLabel: "None" | "Low (Historical)" | "Moderate (Historical)";
  dataSourceLabel: string;
  citations: TelecomCitation[];
  mnpWarning: string;
  mnpWarningHi: string;
  checkedAt: string;
  error?: string;
}

function safePublicHref(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function scoreCircleMentions(text: string): Map<string, number> {
  const lower = text.toLowerCase();
  const scores = new Map<string, number>();

  for (const circle of INDIAN_TELECOM_CIRCLES) {
    let hits = 0;
    for (const alias of circle.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Short 2-3 letter aliases need strict boundary + not matching common English words
      if (alias.length <= 2) continue;
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      if (re.test(lower)) {
        hits += alias.includes(" ") ? 3 : 2;
      }
    }
    if (hits > 0) {
      scores.set(circle.id, hits);
    }
  }
  return scores;
}

function detectOperators(text: string): string[] {
  const matched: string[] = [];
  for (const op of KNOWN_OPERATORS) {
    if (op.patterns.some((re) => re.test(text))) {
      matched.push(op.canonical);
    }
  }
  return matched;
}

async function searchPublicPrefix(
  prefix4: string
): Promise<{ ok: true; citations: TelecomCitation[]; providerLabel: string } | { ok: false; error: string }> {
  const query = `"${prefix4}" Indian mobile number prefix telecom circle original operator DoT MSC`;

  if (isTavilyConfigured()) {
    const apiKey = process.env.TAVILY_API_KEY?.trim() || "";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: "basic",
          max_results: 5,
          include_answer: false,
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        const citations: TelecomCitation[] = [];
        for (const item of data.results ?? []) {
          const href = item.url ? safePublicHref(item.url) : null;
          if (!href) continue;
          citations.push({
            title: (item.title || "Public telecom reference").slice(0, 140),
            url: href,
            snippet: (item.content || "").slice(0, 320),
            provider: "tavily",
          });
        }
        return { ok: true, citations, providerLabel: "Tavily Public Web Index (4-digit prefix only)" };
      }
    } catch {
      // Fall through to Brave if configured
    } finally {
      clearTimeout(timer);
    }
  }

  if (isBraveConfigured()) {
    const apiKey = process.env.BRAVE_SEARCH_API_KEY?.trim() || "";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`;
      const res = await fetch(url, {
        headers: { Accept: "application/json", "X-Subscription-Token": apiKey },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
        };
        const citations: TelecomCitation[] = [];
        for (const item of data.web?.results ?? []) {
          const href = item.url ? safePublicHref(item.url) : null;
          if (!href) continue;
          citations.push({
            title: (item.title || "Public telecom reference").slice(0, 140),
            url: href,
            snippet: (item.description || "").slice(0, 320),
            provider: "brave",
          });
        }
        return { ok: true, citations, providerLabel: "Brave Public Web Index (4-digit prefix only)" };
      }
    } catch {
      // Return unavailable below
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    error: "No live public search provider responded. Validation completed locally only.",
  };
}

export async function lookupIndianNumberIntelligence(
  rawPhone: string,
  lookupPublicAllocation: boolean
): Promise<TelecomAllocationLookupResult> {
  const validation = validateIndianMobileNumber(rawPhone);
  const checkedAt = new Date().toISOString();
  const privacyNote =
    "Privacy safeguard: Only the non-identifying 4-digit public prefix block (1,000,000 numbers) is ever queried for historical telecom allocation. The remaining 6 digits never leave your request.";
  const privacyNoteHi =
    "गोपनीयता सुरक्षा: ऐतिहासिक टेलीकॉम आवंटन खोजने के लिए केवल पहले 4 सार्वजनिक अंक (10 लाख नंबरों का ब्लॉक) ही उपयोग होते हैं। अंतिम 6 अंक कभी बाहर नहीं भेजे जाते।";
  const mnpWarning =
    "Historical allocation is NOT current location. Due to India's nationwide Mobile Number Portability (MNP), a subscriber may now use a different operator or physically live in a completely different state or country.";
  const mnpWarningHi =
    "ऐतिहासिक आवंटन वर्तमान लोकेशन नहीं है। भारत में मोबाइल नंबर पोर्टेबिलिटी (MNP) के कारण उपयोगकर्ता का वर्तमान ऑपरेटर या राज्य पूरी तरह अलग हो सकता है।";

  if (!validation.valid || !validation.prefix4) {
    return {
      validation,
      lookupPerformed: false,
      privacyNote,
      privacyNoteHi,
      allocationStatus: "invalid_number",
      originalCircle: null,
      originalOperators: [],
      dataKind: "historical_original_allocation",
      confidenceScore: 0,
      confidenceLabel: "None",
      dataSourceLabel: "Local DoT Numbering Plan Validator",
      citations: [],
      mnpWarning,
      mnpWarningHi,
      checkedAt,
    };
  }

  if (!lookupPublicAllocation) {
    return {
      validation,
      lookupPerformed: false,
      privacyNote,
      privacyNoteHi,
      allocationStatus: "not_requested",
      originalCircle: null,
      originalOperators: [],
      dataKind: "historical_original_allocation",
      confidenceScore: 0,
      confidenceLabel: "None",
      dataSourceLabel: "Local DoT Numbering Plan Validator",
      citations: [],
      mnpWarning,
      mnpWarningHi,
      checkedAt,
    };
  }

  const searchRes = await searchPublicPrefix(validation.prefix4);
  if (!searchRes.ok) {
    return {
      validation,
      lookupPerformed: true,
      privacyNote,
      privacyNoteHi,
      allocationStatus: "provider_unavailable",
      originalCircle: null,
      originalOperators: [],
      dataKind: "historical_original_allocation",
      confidenceScore: 0,
      confidenceLabel: "None",
      dataSourceLabel: "Local DoT Numbering Plan Validator (Public lookup unavailable)",
      citations: [],
      mnpWarning,
      mnpWarningHi,
      checkedAt,
      error: searchRes.error,
    };
  }

  // Only count citations that actually mention the queried 4-digit prefix
  const relevantCitations = searchRes.citations.filter((c) => {
    const combined = `${c.title} ${c.snippet}`;
    return combined.includes(validation.prefix4!);
  });

  if (relevantCitations.length === 0) {
    return {
      validation,
      lookupPerformed: true,
      privacyNote,
      privacyNoteHi,
      allocationStatus: "inconclusive",
      originalCircle: null,
      originalOperators: [],
      dataKind: "historical_original_allocation",
      confidenceScore: 0,
      confidenceLabel: "None",
      dataSourceLabel: searchRes.providerLabel,
      citations: searchRes.citations.slice(0, 3),
      mnpWarning,
      mnpWarningHi,
      checkedAt,
    };
  }

  // Score circle consensus strictly across prefix-matching snippets
  const aggregateScores = new Map<string, number>();
  const circleSourceCounts = new Map<string, number>();
  const operatorSourceCounts = new Map<string, number>();

  for (const cite of relevantCitations) {
    const blob = `${cite.title} ${cite.snippet}`;
    const cScores = scoreCircleMentions(blob);
    for (const [cid, sc] of cScores.entries()) {
      aggregateScores.set(cid, (aggregateScores.get(cid) ?? 0) + sc);
      circleSourceCounts.set(cid, (circleSourceCounts.get(cid) ?? 0) + 1);
    }
    for (const op of detectOperators(blob)) {
      operatorSourceCounts.set(op, (operatorSourceCounts.get(op) ?? 0) + 1);
    }
  }

  const rankedCircles = Array.from(aggregateScores.entries()).sort((a, b) => b[1] - a[1]);
  const topCircleEntry = rankedCircles[0];

  if (!topCircleEntry) {
    return {
      validation,
      lookupPerformed: true,
      privacyNote,
      privacyNoteHi,
      allocationStatus: "inconclusive",
      originalCircle: null,
      originalOperators: Array.from(operatorSourceCounts.keys()).slice(0, 2),
      dataKind: "historical_original_allocation",
      confidenceScore: 15,
      confidenceLabel: "Low (Historical)",
      dataSourceLabel: searchRes.providerLabel,
      citations: relevantCitations.slice(0, 5),
      mnpWarning,
      mnpWarningHi,
      checkedAt,
    };
  }

  const matchedCircle = INDIAN_TELECOM_CIRCLES.find((c) => c.id === topCircleEntry[0]) ?? null;
  const agreeingSources = circleSourceCounts.get(topCircleEntry[0]) ?? 1;
  const secondScore = rankedCircles[1]?.[1] ?? 0;

  // Honest confidence scoring capped at 65% because historical DoT allocation != current location (MNP)
  let confidenceScore = 30;
  if (agreeingSources >= 2) confidenceScore += 18;
  if (agreeingSources >= 3) confidenceScore += 10;
  if (secondScore > 0 && topCircleEntry[1] - secondScore <= 2) {
    // Competing circle mentions reduce confidence honestly
    confidenceScore = Math.max(20, confidenceScore - 15);
  }
  confidenceScore = Math.min(65, confidenceScore);

  const rankedOperators = Array.from(operatorSourceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([op]) => op)
    .slice(0, 3);

  return {
    validation,
    lookupPerformed: true,
    privacyNote,
    privacyNoteHi,
    allocationStatus: "matched",
    originalCircle: matchedCircle,
    originalOperators: rankedOperators,
    dataKind: "historical_original_allocation",
    confidenceScore,
    confidenceLabel: confidenceScore >= 48 ? "Moderate (Historical)" : "Low (Historical)",
    dataSourceLabel: searchRes.providerLabel,
    citations: relevantCitations.slice(0, 5),
    mnpWarning,
    mnpWarningHi,
    checkedAt,
  };
}
