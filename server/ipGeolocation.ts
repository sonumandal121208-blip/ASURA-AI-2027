import net from "node:net";

export interface IpGeolocationResult {
  ok: true;
  ip: string;
  ipVersion: 4 | 6;
  city: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  timezone: string | null;
  isp: string | null;
  org: string | null;
  asn: string | null;
  approxCoords: { lat: number; lng: number } | null;
  approxRadiusMeters: number;
  granularity: "city" | "region" | "country" | "unknown";
  confidenceScore: number; // 0..65 — IP geo is never street-level GPS
  confidenceLabel: "Low (Approximate)" | "Moderate (Approximate)";
  dataSourceLabel: string;
  dataKind: "ip_network_estimate";
  limitationsNote: string;
  limitationsNoteHi: string;
  checkedAt: string;
}

export interface IpValidationError {
  ok: false;
  errorCode: string;
  error: string;
  errorHi: string;
  status: number;
}

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // Current network
  if (a === 10) return true; // Private RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT RFC6598
  if (a === 127) return true; // Loopback
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // Private RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // Private RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  if (lower.startsWith("::ffff:")) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIPv4(mapped);
    }
    return true;
  }
  if (/^(fc|fd)/i.test(lower)) return true; // Unique local fc00::/7
  if (/^fe[89ab]/i.test(lower)) return true; // Link-local fe80::/10
  if (lower.startsWith("ff")) return true; // Multicast
  if (lower.startsWith("2001:db8:") || lower === "2001:db8::") return true; // Documentation
  return false;
}

export function validatePublicIp(raw: unknown): { ok: true; ip: string; version: 4 | 6 } | IpValidationError {
  if (typeof raw !== "string" || !raw.trim()) {
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_IP",
      error: "Please enter a valid public IPv4 or IPv6 address.",
      errorHi: "कृपया एक मान्य सार्वजनिक IPv4 या IPv6 पता दर्ज करें।",
    };
  }

  const trimmed = raw.trim();
  const version = net.isIP(trimmed);
  if (version !== 4 && version !== 6) {
    return {
      ok: false,
      status: 400,
      errorCode: "INVALID_IP",
      error: "Invalid IP format. Enter an IPv4 (e.g. 8.8.8.8) or IPv6 address — domain names are not accepted.",
      errorHi: "अमान्य IP प्रारूप। केवल IPv4 (जैसे 8.8.8.8) या IPv6 पता दर्ज करें।",
    };
  }

  const isReserved =
    version === 4 ? isPrivateOrReservedIPv4(trimmed) : isPrivateOrReservedIPv6(trimmed);
  if (isReserved) {
    return {
      ok: false,
      status: 400,
      errorCode: "PRIVATE_IP_BLOCKED",
      error: "Private, loopback, link-local, or reserved IP addresses cannot be geolocated.",
      errorHi: "निजी, लोकल, लूपबैक या आरक्षित IP पते की जियोलोकेशन नहीं की जा सकती।",
    };
  }

  return { ok: true, ip: trimmed, version };
}

function buildGranularity(city: string | null, region: string | null, country: string | null): {
  granularity: "city" | "region" | "country" | "unknown";
  radius: number;
  confidence: number;
} {
  if (city) {
    return { granularity: "city", radius: 28_000, confidence: 55 };
  }
  if (region) {
    return { granularity: "region", radius: 120_000, confidence: 38 };
  }
  if (country) {
    return { granularity: "country", radius: 350_000, confidence: 22 };
  }
  return { granularity: "unknown", radius: 0, confidence: 0 };
}

function sanitizeFiniteCoord(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return { lat, lng };
  }
  return null;
}

const LIMITATIONS_EN =
  "Approximate ISP routing estimate ONLY — NOT GPS or a street address. VPNs, mobile carrier NAT gateways, and corporate networks often place IP coordinates in a different city or data center.";
const LIMITATIONS_HI =
  "यह केवल ISP नेटवर्क राउटिंग का अनुमानित क्षेत्र है — GPS या सटीक पता नहीं। VPN, मोबाइल नेटवर्क गेटवे और डेटा सेंटर के कारण IP स्थान अलग शहर दिखा सकता है।";

export async function lookupPublicIpGeolocation(
  rawIp: unknown
): Promise<IpGeolocationResult | IpValidationError> {
  const checked = validatePublicIp(rawIp);
  if (!checked.ok) return checked;

  const { ip, version } = checked;
  const checkedAt = new Date().toISOString();

  // Primary HTTPS provider (no key required, 1,000 req/day/IP): ipwho.is
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          message?: string;
          city?: string;
          region?: string;
          country?: string;
          country_code?: string;
          latitude?: number;
          longitude?: number;
          timezone?: { id?: string };
          connection?: { isp?: string; org?: string; asn?: number };
        };
        if (data.success === true) {
          const city = typeof data.city === "string" && data.city.trim() ? data.city.trim() : null;
          const region = typeof data.region === "string" && data.region.trim() ? data.region.trim() : null;
          const country = typeof data.country === "string" && data.country.trim() ? data.country.trim() : null;
          const coords = sanitizeFiniteCoord(data.latitude, data.longitude);
          const g = buildGranularity(city, region, country);

          return {
            ok: true,
            ip,
            ipVersion: version,
            city,
            region,
            country,
            countryCode: typeof data.country_code === "string" ? data.country_code : null,
            timezone: typeof data.timezone?.id === "string" ? data.timezone.id : null,
            isp: typeof data.connection?.isp === "string" ? data.connection.isp : null,
            org: typeof data.connection?.org === "string" ? data.connection.org : null,
            asn: typeof data.connection?.asn === "number" ? `AS${data.connection.asn}` : null,
            approxCoords: coords,
            approxRadiusMeters: g.radius,
            granularity: g.granularity,
            confidenceScore: coords ? g.confidence : Math.max(0, g.confidence - 15),
            confidenceLabel: g.confidence >= 45 ? "Moderate (Approximate)" : "Low (Approximate)",
            dataSourceLabel: "ipwho.is (Public IP Geolocation Database)",
            dataKind: "ip_network_estimate",
            limitationsNote: LIMITATIONS_EN,
            limitationsNoteHi: LIMITATIONS_HI,
            checkedAt,
          };
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fall through to ipapi.co
  }

  // Secondary HTTPS fallback (no key): ipapi.co
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
        headers: { Accept: "application/json", "User-Agent": "ASURA-AI-Location-Intel/1.0" },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          error?: boolean;
          city?: string;
          region?: string;
          country_name?: string;
          country_code?: string;
          timezone?: string;
          org?: string;
          asn?: string;
          latitude?: number;
          longitude?: number;
        };
        if (!data.error) {
          const city = typeof data.city === "string" && data.city.trim() ? data.city.trim() : null;
          const region = typeof data.region === "string" && data.region.trim() ? data.region.trim() : null;
          const country =
            typeof data.country_name === "string" && data.country_name.trim()
              ? data.country_name.trim()
              : null;
          const coords = sanitizeFiniteCoord(data.latitude, data.longitude);
          const g = buildGranularity(city, region, country);

          return {
            ok: true,
            ip,
            ipVersion: version,
            city,
            region,
            country,
            countryCode: typeof data.country_code === "string" ? data.country_code : null,
            timezone: typeof data.timezone === "string" ? data.timezone : null,
            isp: typeof data.org === "string" ? data.org : null,
            org: typeof data.org === "string" ? data.org : null,
            asn: typeof data.asn === "string" ? data.asn : null,
            approxCoords: coords,
            approxRadiusMeters: g.radius,
            granularity: g.granularity,
            confidenceScore: coords ? g.confidence : Math.max(0, g.confidence - 15),
            confidenceLabel: g.confidence >= 45 ? "Moderate (Approximate)" : "Low (Approximate)",
            dataSourceLabel: "ipapi.co (Public IP Geolocation Database)",
            dataKind: "ip_network_estimate",
            limitationsNote: LIMITATIONS_EN,
            limitationsNoteHi: LIMITATIONS_HI,
            checkedAt,
          };
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Return explicit upstream unavailable error
  }

  return {
    ok: false,
    status: 502,
    errorCode: "IP_GEO_UNAVAILABLE",
    error: "Public IP geolocation providers are temporarily unreachable or rate-limited. No coordinates were fabricated.",
    errorHi: "सार्वजनिक IP जियोलोकेशन सेवा अभी उपलब्ध नहीं है या दर-सीमा पर है। कोई नकली निर्देशांक नहीं बनाए गए।",
  };
}
