import net from "net";

export type UrlValidationResult =
  | { valid: true; normalizedUrl: string }
  | { valid: false; error: string };

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number(segment));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b] = parts;

  // 0.0.0.0/8 ("this" network)
  if (a === 0) return true;
  // 10.0.0.0/8 (private)
  if (a === 10) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16 (private)
  if (a === 192 && b === 168) return true;

  return false;
}

function isBlockedIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase();

  // Loopback (::1) and unspecified (::)
  if (ip === "::1" || ip === "0:0:0:0:0:0:0:1" || ip === "::" || ip === "0:0:0:0:0:0:0:0") {
    return true;
  }

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice("::ffff:".length);
    if (net.isIPv4(mapped)) {
      return isBlockedIpv4(mapped);
    }
    const hexGroups = mapped.split(":");
    if (hexGroups.length === 2) {
      const high = parseInt(hexGroups[0], 16);
      const low = parseInt(hexGroups[1], 16);
      if (!Number.isNaN(high) && !Number.isNaN(low)) {
        const reconstructed = [
          (high >> 8) & 0xff,
          high & 0xff,
          (low >> 8) & 0xff,
          low & 0xff,
        ].join(".");
        return isBlockedIpv4(reconstructed);
      }
    }
  }

  // Link-local (fe80::/10) and Unique Local Addresses (fc00::/7)
  if (
    ip.startsWith("fe80:") ||
    ip.startsWith("fe9") ||
    ip.startsWith("fea") ||
    ip.startsWith("feb") ||
    ip.startsWith("fc") ||
    ip.startsWith("fd")
  ) {
    return true;
  }

  return false;
}

export function validateCustomTargetUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: "Custom target URL cannot be empty" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Invalid target URL format" };
  }

  if (parsed.protocol !== "https:") {
    return {
      valid: false,
      error: "Custom target URL must use the https:// protocol",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: "Custom target URL must not include credentials",
    };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) {
    return { valid: false, error: "Custom target URL is missing a hostname" };
  }

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    return {
      valid: false,
      error: `Blocked host "${hostname}": localhost and .local targets are not permitted`,
    };
  }

  if (net.isIPv4(hostname) && isBlockedIpv4(hostname)) {
    return {
      valid: false,
      error: `Blocked IPv4 address "${hostname}": private, loopback, and link-local ranges are not permitted`,
    };
  }

  if (net.isIPv6(hostname) && isBlockedIpv6(hostname)) {
    return {
      valid: false,
      error: `Blocked IPv6 address "${hostname}": loopback, link-local, and private ranges are not permitted`,
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}
