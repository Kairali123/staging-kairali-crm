import { z } from "zod";
import { createHash } from "node:crypto";
export const scheduleStatuses = [
  "Scheduled",
  "Ready for Vendor API",
  "Draft",
  "Paused",
  "Hold",
  "Sent",
] as const;
export const scheduleDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s,
    "Invalid calendar date",
  );
export const scheduleTime = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, "Use a valid IST time");
export function scheduleActive(status: string) {
  return ["Scheduled", "Ready for Vendor API"].includes(status);
}
export function preparedScheduleStatus(status: string, html: string) {
  return ["Sent", "Hold", "Paused", "Draft"].includes(status)
    ? status
    : html.length > 20
      ? "Ready for Vendor API"
      : status;
}
export function scheduleIdentity(
  templateId: string,
  date: string,
  time: string,
  slot: number,
) {
  return createHash("sha256")
    .update([templateId, date, time, String(slot)].join("|"))
    .digest("hex")
    .slice(0, 36);
}

/** Only deliberate validation messages may reach clients; database errors stay private. */
export function scheduleFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (error instanceof z.ZodError)
    return { status: 400, error: "Invalid schedule fields" };
  if (message === "Invalid request origin")
    return { status: 403, error: message };
  if (message.startsWith("Upload exceeds"))
    return { status: 413, error: message };
  if (
    [
      "A historical sent record cannot have a future date",
      "Choose a status or activation change, not both",
      "Record past sends through the historical reporting registration, not an activation toggle",
    ].includes(message)
  )
    return { status: 400, error: message };
  return { status: 500, error: "Schedule storage unavailable. Please retry." };
}
