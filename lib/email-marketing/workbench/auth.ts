import type { NextRequest } from "next/server";
import { getSessionUser, hasAnyPermission } from "../../authz";
export function actor(req: NextRequest, write = false) {
  const u = getSessionUser(req);
  if (!u) return null;
  const role = String(u.role || "")
    .trim()
    .toLowerCase()
    .replace(/ /g, "_");
  if (["super_admin", "admin"].includes(role)) return u;
  if (!write && hasAnyPermission(u, ["email_marketing.view"])) return u;
  return null;
}
export function requireOrigin(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin)
    throw Error("Invalid request origin");
}
export const headers = { "Cache-Control": "private, no-store" };
export async function boundedJson(req: NextRequest) {
  if (Number(req.headers.get("content-length") || 0) > 3_000_000)
    throw Error("Upload exceeds 3 MB");
  const reader = req.body?.getReader();
  if (!reader) throw Error("Request body required");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 3_000_000) {
      await reader.cancel();
      throw Error("Upload exceeds 3 MB");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
