/* ---------------- Strict Public Host / IP Validators (Zero Private/Metadata Targets) ---------------- */
export function isValidPublicDomain(raw: string): boolean {
  const candidate = raw.trim().toLowerCase().replace(/\.$/, "");
  if (!candidate || candidate.length > 253) return false;
  if (
    candidate === "localhost" ||
    candidate.endsWith(".local") ||
    candidate.endsWith(".internal") ||
    candidate.endsWith(".localhost")
  ) {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(candidate)) return false;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(candidate);
}

export function isValidPublicIpv4Or6(raw: string): boolean {
  const ip = raw.trim();
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const octets = m.slice(1).map(Number);
    if (octets.some((o) => o < 0 || o > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return false;
    }
    return true;
  }
  // Basic public IPv6 check: reject loopback, link-local, unique-local, unspecified
  if (!/^[0-9a-fA-F:]+$/.test(ip) || !ip.includes(":")) return false;
  const lower = ip.toLowerCase();
  if (
    lower === "::" ||
    lower === "::1" ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("ff")
  ) {
    return false;
  }
  return true;
}
