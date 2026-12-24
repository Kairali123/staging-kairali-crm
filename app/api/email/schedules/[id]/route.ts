import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  actor,
  boundedJson,
  headers,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import {
  scheduleStatuses,
  scheduleDate,
  scheduleTime,
  scheduleFailure,
} from "@/lib/email-marketing/schedule-rules";
const getPool = async () => (await import("@/lib/db")).getPool();
const patch = z
  .object({
    status: z.enum(scheduleStatuses).optional(),
    isActive: z.boolean().optional(),
    scheduledDate: scheduleDate.optional(),
    sendTimeIst: scheduleTime.optional(),
    subject: z.string().trim().min(2).max(255).optional(),
    htmlContent: z.string().min(20).max(600000).optional(),
    templateName: z.string().trim().min(1).max(140).optional(),
    templateId: z.string().max(120).optional(),
  })
  .strict();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  try {
    requireOrigin(req);
    const { id } = await context.params;
    z.string()
      .regex(/^[a-zA-Z0-9-]{1,80}$/)
      .parse(id);
    const body = patch.parse(await boundedJson(req));
    const pool = await getPool();

    const [old] = await pool.query<import("mysql2").RowDataPacket[]>(
      "SELECT status FROM email_marketing_schedules WHERE id=?",
      [id],
    );
    if (!old[0])
      return NextResponse.json(
        { error: "Schedule not found" },
        { status: 404, headers },
      );
    if (old[0].status === "Sent")
      return NextResponse.json(
        {
          error:
            "Sent history is locked; create a separate future edition instead.",
        },
        { status: 409, headers },
      );
    if (body.status === "Sent")
      throw Error(
        "Record past sends through the historical reporting registration, not an activation toggle",
      );
    const updates: string[] = [];
    const values: any[] = [];

    if (typeof body.isActive === "boolean") {
      if (body.status)
        throw Error("Choose a status or activation change, not both");
      updates.push("status = ?");
      values.push(body.isActive ? "Scheduled" : "Hold");
    }
    if (body.scheduledDate) {
      updates.push("scheduled_date = ?");
      values.push(body.scheduledDate);
    }
    if (body.sendTimeIst) {
      updates.push("send_time_ist = ?");
      values.push(body.sendTimeIst);
    }
    if (typeof body.status === "string" && body.status.trim()) {
      updates.push("status = ?");
      values.push(body.status.trim().slice(0, 32));
    }
    if (typeof body.subject === "string" && body.subject.trim()) {
      updates.push("subject = ?");
      values.push(body.subject.trim().slice(0, 255));
    }
    if (typeof body.htmlContent === "string" && body.htmlContent.trim()) {
      updates.push("html_content = ?");
      values.push(body.htmlContent);
    }
    if (typeof body.templateName === "string" && body.templateName.trim()) {
      updates.push("template_name = ?");
      values.push(body.templateName.trim().slice(0, 140));
    }
    if (typeof body.templateId === "string") {
      updates.push("template_id = ?");
      values.push(body.templateId.trim().slice(0, 120) || null);
    }

    if (updates.length === 0) {
      return NextResponse.json(
        { success: false, error: "No fields to update" },
        { status: 400 },
      );
    }

    values.push(id);
    const [result] = await pool.query<any>(
      `UPDATE email_marketing_schedules SET ${updates.join(", ")} WHERE id = ? AND status <> 'Sent'`,
      values,
    );

    if (!result?.affectedRows) {
      return NextResponse.json(
        { success: false, error: "Schedule not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    const failure = scheduleFailure(err);
    return NextResponse.json(
      { success: false, error: failure.error },
      { status: failure.status, headers },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  try {
    requireOrigin(req);
    const { id } = await context.params;
    z.string()
      .regex(/^[a-zA-Z0-9-]{1,80}$/)
      .parse(id);
    const pool = await getPool();
    const [locked] = await pool.query<import("mysql2").RowDataPacket[]>(
      "SELECT status FROM email_marketing_schedules WHERE id=?",
      [id],
    );
    if (locked[0]?.status === "Sent")
      return NextResponse.json(
        { error: "Sent history is locked" },
        { status: 409, headers },
      );
    const [result] = await pool.query<any>(
      `DELETE FROM email_marketing_schedules WHERE id = ? AND status <> 'Sent'`,
      [id],
    );
    if (!result?.affectedRows) {
      return NextResponse.json(
        { success: false, error: "Schedule not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    const failure = scheduleFailure(err);
    return NextResponse.json(
      { success: false, error: failure.error },
      { status: failure.status, headers },
    );
  }
}
