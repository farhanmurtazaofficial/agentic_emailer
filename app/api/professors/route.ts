import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import {
  computeCountryBreakdown,
  computeStats,
  extractErrorMessage,
  isSupabaseConfigured,
  listLogs,
  listProfessors,
  updateProfessor,
} from "@/lib/db";
import { isSmtpConfigured } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { professors, mode } = await listProfessors();
    const stats = computeStats(professors);
    const countries = computeCountryBreakdown(professors);
    const logs = await listLogs(40);
    return NextResponse.json({
      professors,
      stats,
      countries,
      logs,
      config: {
        mode,
        supabaseConfigured: isSupabaseConfigured(),
        smtpConfigured: isSmtpConfigured(),
      },
    });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Failed to load professors") }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "Please log in to the Dashboard first." }, { status: 401 });
    }
    const body = await req.json();
    const id = Number(body.id);
    if (!id) return NextResponse.json({ error: "Missing professor id" }, { status: 400 });

    const allowed = new Set([
      "status",
      "subject",
      "body",
      "notes",
      "country",
      "attachments",
      "scheduled_at",
      "sent_at",
      "replied_at",
      "reply_snippet",
      "followup_count",
    ]);
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body)) {
      if (allowed.has(k)) patch[k] = v;
    }

    const updated = await updateProfessor(id, patch);
    return NextResponse.json({ ok: true, professor: updated });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Update failed") }, { status: 500 });
  }
}
