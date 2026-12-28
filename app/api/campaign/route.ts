import { NextRequest, NextResponse } from "next/server";
import { extractErrorMessage, getCampaign, isSupabaseConfigured, saveCampaign } from "@/lib/db";
import { isSmtpConfigured } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const campaign = await getCampaign();
    const { cv_base64, ...safe } = campaign;
    return NextResponse.json({
      campaign: { ...safe, has_cv_pdf: Boolean(cv_base64) },
      supabaseConfigured: isSupabaseConfigured(),
      smtpConfigured: isSmtpConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Failed to load campaign") }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const saved = await saveCampaign({
      target_country: String(body.target_country || "China"),
      target_count: Number(body.target_count || 36),
      research_field: String(body.research_field || ""),
      degree_program: String(body.degree_program || "Master's — CSC Scholarship"),
      intake_term: String(body.intake_term || "Fall 2027"),
      email_tone: String(body.email_tone || "Formal & Academic / Respectful & Focused (Recommended)"),
      professor_type: String(body.professor_type || "New / Early-Career Professor (Active hiring, new labs)"),
      targeting_notes: String(body.targeting_notes || ""),
      sender_name: String(body.sender_name || ""),
      sender_email: String(body.sender_email || ""),
      sender_phone: String(body.sender_phone || ""),
      notify_same_email: Boolean(body.notify_same_email),
      notify_email: String(body.notify_email || ""),
      test_mode: body.test_mode !== undefined ? Boolean(body.test_mode) : true,
      test_email: String(body.test_email || ""),
      cv_filename: body.cv_filename ?? undefined,
      cv_drive_url: body.cv_drive_url ?? undefined,
      cv_base64: body.cv_base64 ?? undefined,
      daily_send_limit: Number(body.daily_send_limit || 6),
      followup_after_days: Number(body.followup_after_days || 6),
      max_followups: Number(body.max_followups || 1),
      setup_completed: true,
    });
    const { cv_base64, ...safe } = saved;
    return NextResponse.json({ ok: true, campaign: { ...safe, has_cv_pdf: Boolean(cv_base64) } });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Failed to save campaign") }, { status: 500 });
  }
}
