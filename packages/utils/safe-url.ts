import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Server-only checks that a URL points at the public internet, for anything that fetches a URL a person typed or a
 * page linked to (embed detection on the website, the admin career scraper). The host name is resolved and every
 * address must be public, so names that point inside a network, numeric IP spellings and redirects to internal hosts
 * are all refused.
 */

/** An IPv4 address written inside an IPv6 one (mapped, NAT64, 6to4), or null. */
function embeddedV4(v6: string): string | null {
  const dotted = v6.match(/^(?:::ffff:|::ffff:0:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return dotted[1];
  // The same in hex groups: ::ffff:7f00:1, 64:ff9b::a9fe:a9fe, 2002:7f00:0001::
  const hex = v6.match(/^(?:::ffff:|::ffff:0:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/) ?? v6.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4})(?::|$)/);
  if (!hex) return null;
  const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16);
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

/**
 * True for every address that is not on the public internet: loopback, private networks, link-local (which holds
 * the cloud metadata address 169.254.169.254), carrier NAT, test and benchmark ranges, multicast and reserved
 * space, and any IPv6 form that carries one of those IPv4 addresses inside it.
 */
export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase().replace(/%.*$/, "");
    if (v === "::1" || v === "::") return true;
    const inner = embeddedV4(v);
    if (inner) return isPrivateAddress(inner);
    // Unique local fc00::/7, link-local fe80::/10, old site-local fec0::/10, multicast ff00::/8, documentation 2001:db8::/32.
    if (/^f[cd]/.test(v) || /^fe[89a-f]/.test(v) || v.startsWith("ff") || v.startsWith("2001:db8:") || v.startsWith("2001:0db8:")) return true;
    // A 64:ff9b:: or ::ffff: form we could not read is refused rather than trusted.
    if (v.startsWith("64:ff9b:") || v.startsWith("::ffff:")) return true;
    return false;
  }
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/**
 * Public web address only: https (or http when allowed) on the default port, no credentials, no IP literals, and every
 * address the name resolves to is public.
 */
export async function isSafePublicUrl(url: URL, opts: { allowHttp?: boolean } = {}): Promise<boolean> {
  const httpOk = opts.allowHttp && url.protocol === "http:";
  if (url.protocol !== "https:" && !httpOk) return false;
  if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")) return false;
  if (url.username || url.password) return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || /^[\d.]+$/.test(host) || /^0x/i.test(host)) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}
