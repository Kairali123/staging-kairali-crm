import dns from "node:dns/promises";
import https from "node:https";
import { isIP } from "node:net";

export function publicAddress(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0)
    );
  }
  if (isIP(ip) === 6) {
    const s = ip.toLowerCase();
    return (
      !s.includes(".") &&
      !s.startsWith("::") &&
      !s.startsWith("fc") &&
      !s.startsWith("fd") &&
      !s.startsWith("fe") &&
      !s.startsWith("ff") &&
      !s.startsWith("2001:db8") &&
      !s.startsWith("2002:") &&
      s.startsWith("2")
    );
  }
  return false;
}
// Pin the validated address on the actual TLS connection. Every redirect is checked again.
export async function publicAssetFetch(
  raw: string,
  method: "GET" | "HEAD" = "GET",
  redirects = 0,
  deadline = Date.now() + 15000,
): Promise<{ status: number; type: string; bytes: Buffer; url: string }> {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    (u.port && u.port !== "443") ||
    u.hostname.endsWith(".local") ||
    u.hostname === "localhost"
  )
    throw Error("Use a public HTTPS URL");
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw Error("Destination timed out");
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    dns.lookup(u.hostname, { all: true }),
    new Promise<never>((_resolve, reject) => {
      dnsTimer = setTimeout(
        () => reject(Error("DNS lookup timed out")),
        Math.min(remaining, 10000),
      );
    }),
  ]).finally(() => clearTimeout(dnsTimer));
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw Error("Private or reserved address blocked");
  const target = addresses[0];
  const response = await new Promise<{
    status: number;
    type: string;
    bytes: Buffer;
    location?: string;
  }>((resolve, reject) => {
    const req = https.request(
      u,
      {
        method,
        family: target.family,
        headers: {
          "User-Agent": "Kairali-Newsletter-Preflight/1.0",
          Accept: "text/html,image/*;q=0.8,*/*;q=0.5",
        },
        lookup: ((
          _host: unknown,
          _options: unknown,
          cb: (e: null, ip: string, f: number) => void,
        ) => cb(null, target.address, target.family)) as never,
      },
      (res) => {
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (b: Buffer) => {
          size += b.length;
          if (size > 2_000_000) {
            req.destroy(Error("Remote file exceeds 2 MB"));
            return;
          }
          chunks.push(b);
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode || 0,
            type: String(res.headers["content-type"] || ""),
            bytes: Buffer.concat(chunks),
            location: res.headers.location,
          }),
        );
        res.on("error", reject);
      },
    );
    const timer = setTimeout(
      () => req.destroy(Error("Destination timed out")),
      Math.max(1, deadline - Date.now()),
    );
    req.on("close", () => clearTimeout(timer));
    req.setTimeout(Math.max(1, deadline - Date.now()), () =>
      req.destroy(Error("Destination timed out")),
    );
    req.on("error", reject);
    req.end();
  });
  if (
    [301, 302, 303, 307, 308].includes(response.status) &&
    response.location
  ) {
    if (redirects >= 4) throw Error("Too many redirects");
    return publicAssetFetch(
      new URL(response.location, u).href,
      method,
      redirects + 1,
      deadline,
    );
  }
  return { ...response, url: u.href };
}

export async function publicFetch(
  raw: string,
  method: "GET" | "HEAD" = "GET",
  redirects = 0,
  deadline = Date.now() + 15000,
) {
  const { bytes, ...rest } = await publicAssetFetch(
    raw,
    method,
    redirects,
    deadline,
  );
  return { ...rest, body: bytes.toString("utf8") };
}
