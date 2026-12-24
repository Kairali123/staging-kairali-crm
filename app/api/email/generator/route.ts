import {
  actor,
  boundedJson,
  headers,
  requireOrigin,
} from "@/lib/email-marketing/workbench/auth";
import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

import {
  buildFallbackCopy,
  renderKairaliGeneratedEmailHtml,
  type GeneratedEmailCopy,
} from "@/lib/email-marketing/html-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const generateSchema = z.object({
  topic: z.string().trim().min(3, "Please enter an email topic").max(200),
  highlights: z
    .string()
    .trim()
    .min(5, "Please share key points or products to include")
    .max(3000),
  layout: z
    .enum(["editorial", "newsletter", "b2b_trade", "festive_offer"])
    .default("editorial"),
  audience: z
    .string()
    .trim()
    .max(140)
    .default("All Database Clients & Trade Partners"),
  tone: z.string().trim().max(100).default("Executive & Luxury Ayurveda"),
  ctaText: z.string().trim().max(60).default("Submit Enquiry →"),
  ctaUrl: z
    .string()
    .trim()
    .max(300)
    .default("https://staging-kairali-crm.vercel.app/launch-enquiry"),
  includePriyaChat: z.boolean().default(true),
  includeConcernStrip: z.boolean().default(true),
  includeEnquiryBox: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  if (!actor(req, true))
    return NextResponse.json(
      { error: "Administrator access required" },
      { status: 403, headers },
    );

  try {
    requireOrigin(req);
    const raw = (await boundedJson(req)) as any;
    const parsed = generateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues.map((i) => i.message).join(", "),
        },
        { status: 400 },
      );
    }

    const input = parsed.data;
    let copy: GeneratedEmailCopy = buildFallbackCopy(input);
    let usedAi = false;

    const apiKey = process.env.OPENAI_API_KEY;
    if (apiKey) {
      try {
        const openai = new OpenAI({ apiKey });
        const completion = await openai.chat.completions.create({
          model: "gpt-4o-mini",
          temperature: 0.65,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "You are an executive Ayurvedic brand copywriter for Kairali Ayurvedic Products (Est. 1908). Write clean, anti-spam, management-level email marketing copy (no ALL CAPS shouting, no exclamation spam, no unverified medical cure claims). Return strict JSON with keys: subject, preheader, eyebrow, headline, intro, sectionTitle, sectionSubtitle, items (array of 2 to 4 objects each with badge, title, tagline, description, bullets [3 concise strings]), calloutTitle, calloutText.",
            },
            {
              role: "user",
              content: `Create email copy for:\nTopic: ${input.topic}\nLayout Style: ${input.layout}\nTarget Audience: ${input.audience}\nTone: ${input.tone}\nKey Points / Products / Offers:\n${input.highlights}`,
            },
          ],
        });

        const rawContent = completion.choices?.[0]?.message?.content;
        if (rawContent) {
          const aiJson = JSON.parse(rawContent);
          if (
            aiJson &&
            typeof aiJson.headline === "string" &&
            Array.isArray(aiJson.items) &&
            aiJson.items.length > 0
          ) {
            copy = {
              subject: String(aiJson.subject || copy.subject).slice(0, 180),
              preheader: String(aiJson.preheader || copy.preheader).slice(
                0,
                180,
              ),
              eyebrow: String(aiJson.eyebrow || copy.eyebrow).slice(0, 60),
              headline: String(aiJson.headline || copy.headline).slice(0, 120),
              intro: String(aiJson.intro || copy.intro).slice(0, 500),
              sectionTitle: String(
                aiJson.sectionTitle || copy.sectionTitle,
              ).slice(0, 90),
              sectionSubtitle: String(
                aiJson.sectionSubtitle || copy.sectionSubtitle,
              ).slice(0, 180),
              items: aiJson.items.slice(0, 4).map((it: any, idx: number) => ({
                badge: String(it?.badge || `0${idx + 1} · Highlight`).slice(
                  0,
                  50,
                ),
                title: String(it?.title || "Kairali Highlight").slice(0, 80),
                tagline: String(
                  it?.tagline || "Classical Ayurvedic Wisdom",
                ).slice(0, 90),
                description: String(it?.description || "").slice(0, 320),
                bullets: Array.isArray(it?.bullets)
                  ? it.bullets
                      .slice(0, 3)
                      .map((b: any) => String(b).slice(0, 100))
                  : [],
              })),
              calloutTitle: String(
                aiJson.calloutTitle || copy.calloutTitle,
              ).slice(0, 90),
              calloutText: String(aiJson.calloutText || copy.calloutText).slice(
                0,
                300,
              ),
            };
            usedAi = true;
          }
        }
      } catch (aiErr) {
        console.warn(
          "[api/email/generator] OpenAI fallback triggered:",
          (aiErr as Error)?.message,
        );
      }
    }

    const htmlContent = renderKairaliGeneratedEmailHtml(copy, {
      layout: input.layout,
      ctaText: input.ctaText,
      ctaUrl: input.ctaUrl,
      includePriyaChat: input.includePriyaChat,
      includeConcernStrip: input.includeConcernStrip,
      includeEnquiryBox: input.includeEnquiryBox,
    });

    return NextResponse.json({
      success: true,
      usedAi,
      subject: copy.subject,
      preheader: copy.preheader,
      htmlContent,
    });
  } catch (err: any) {
    if (err instanceof Error && err.message === "Invalid request origin")
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers },
      );
    console.error("[api/email/generator] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "Email Marketing request failed. Please retry.",
      },
      { status: 500 },
    );
  }
}
