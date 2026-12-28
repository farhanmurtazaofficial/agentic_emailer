import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import {
  addLog,
  computeStats,
  extractErrorMessage,
  getCampaign,
  isSupabaseConfigured,
  listProfessors,
  saveCampaign,
  seedDatabase,
  updateProfessor,
} from "@/lib/db";
import { sendFollowupEmail, sendProfessorEmail, sendSummaryNotification } from "@/lib/mailer";
import { checkInboxReplies } from "@/lib/replies";
import { buildAgenticSchedule } from "@/lib/timezone";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;

    // Allow initial seed from Setup Wizard even before dashboard login
    if (action === "seed_db") {
      const count = await seedDatabase();
      return NextResponse.json({ ok: true, message: `Synced ${count} verified China professors into Supabase.` });
    }

    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "Please log in to the Dashboard first." }, { status: 401 });
    }

    const campaign = await getCampaign();

    if (action === "toggle_test_mode") {
      const nextMode = Boolean(body.test_mode);
      const saved = await saveCampaign({ test_mode: nextMode });
      await addLog({
        professor_id: null,
        action: "toggle_test_mode",
        summary: `Switched to ${nextMode ? `TEST MODE (ON → ${saved.test_email})` : "LIVE MODE (OFF → Professors)"}`,
        status: "ok",
      });
      return NextResponse.json({ ok: true, test_mode: nextMode });
    }

    if (action === "save_draft") {
      const id = Number(body.professorId);
      if (!id) return NextResponse.json({ error: "Missing professorId" }, { status: 400 });
      const patch: Record<string, unknown> = { status: "draft" };
      if (body.subject !== undefined) patch.subject = String(body.subject);
      if (body.body !== undefined) patch.body = String(body.body);
      if (Array.isArray(body.attachments)) patch.attachments = body.attachments;
      const updated = await updateProfessor(id, patch);
      await addLog({ professor_id: id, action: "save_draft", summary: `Saved draft for ${updated.name}.`, status: "ok" });
      return NextResponse.json({ ok: true, professor: updated });
    }

    if (action === "schedule_one") {
      const id = Number(body.professorId);
      const scheduledAt = String(body.scheduled_at || "");
      if (!id || !scheduledAt) return NextResponse.json({ error: "Missing professorId or scheduled_at" }, { status: 400 });
      const patch: Record<string, unknown> = { status: "scheduled", scheduled_at: new Date(scheduledAt).toISOString() };
      if (body.subject !== undefined) patch.subject = String(body.subject);
      if (body.body !== undefined) patch.body = String(body.body);
      if (Array.isArray(body.attachments)) patch.attachments = body.attachments;
      const updated = await updateProfessor(id, patch);
      await addLog({
        professor_id: id,
        action: "schedule_one",
        summary: `Scheduled email to ${updated.name} for ${updated.scheduled_at}.`,
        status: "ok",
      });
      return NextResponse.json({ ok: true, professor: updated });
    }

    if (action === "auto_schedule") {
      const { professors } = await listProfessors();
      const ids = Array.isArray(body.professorIds) ? new Set(body.professorIds.map(Number)) : null;
      const target = ids && ids.size > 0 ? professors.filter((p) => ids.has(p.id)) : professors;
      const assignments = buildAgenticSchedule(target, campaign.daily_send_limit || 6);

      for (const a of assignments) {
        await updateProfessor(a.id, { status: "scheduled", scheduled_at: a.scheduled_at });
      }
      await addLog({
        professor_id: null,
        action: "auto_schedule",
        summary: `Agentic Auto-Schedule assigned timezone-matched slots to ${assignments.length} professor(s).`,
        status: "ok",
      });
      return NextResponse.json({ ok: true, count: assignments.length, assignments });
    }

    if (action === "send_one") {
      const id = Number(body.professorId);
      if (!id) return NextResponse.json({ error: "Missing professorId" }, { status: 400 });
      const { professors } = await listProfessors();
      const prof = professors.find((p) => p.id === id);
      if (!prof) return NextResponse.json({ error: "Professor not found" }, { status: 404 });
      if (prof.status === "use_online_form" && !campaign.test_mode) {
        return NextResponse.json({ error: "This professor requires an online form (do not email)." }, { status: 400 });
      }

      const merged = {
        ...prof,
        subject: body.subject !== undefined ? String(body.subject) : prof.subject,
        body: body.body !== undefined ? String(body.body) : prof.body,
        attachments: Array.isArray(body.attachments) ? body.attachments : prof.attachments,
      };

      const res = await sendProfessorEmail(merged, campaign);
      if (isSupabaseConfigured() && !res.testMode && !res.simulated) {
        await updateProfessor(prof.id, {
          subject: merged.subject,
          body: merged.body,
          attachments: merged.attachments,
          status: "sent",
          scheduled_at: null,
          sent_at: new Date().toISOString(),
        });
      } else if (isSupabaseConfigured()) {
        await updateProfessor(prof.id, {
          subject: merged.subject,
          body: merged.body,
          attachments: merged.attachments,
        });
      }

      await addLog({
        professor_id: prof.id,
        action: res.testMode ? "send_test" : "send_one",
        summary: `${res.testMode ? "[TEST MODE → " + res.sentTo + "] " : "Sent → " + res.sentTo + " — "}${prof.name} (${prof.university})`,
        status: res.testMode ? "test_mode" : res.simulated ? "dry_run" : "ok",
      });
      return NextResponse.json({ ok: true, sentTo: res.sentTo, testMode: res.testMode, simulated: res.simulated });
    }

    if (action === "send_batch") {
      const { professors } = await listProfessors();
      const limit = Math.max(1, Number(body.limit || campaign.daily_send_limit || 6));
      const queue = professors.filter((p) => p.status === "pending" || p.status === "draft").slice(0, limit);
      const dispatched: string[] = [];
      for (const p of queue) {
        const res = await sendProfessorEmail(p, campaign);
        if (!res.testMode && !res.simulated) {
          await updateProfessor(p.id, { status: "sent", sent_at: new Date().toISOString(), scheduled_at: null });
        }
        dispatched.push(`${p.name} → ${res.sentTo}`);
        await addLog({
          professor_id: p.id,
          action: res.testMode ? "batch_test" : "batch_send",
          summary: `${res.testMode ? "[TEST] " : ""}Batch email to ${res.sentTo} (${p.name})`,
          status: res.testMode ? "test_mode" : res.simulated ? "dry_run" : "ok",
        });
      }
      return NextResponse.json({ ok: true, count: dispatched.length, dispatched, testMode: campaign.test_mode });
    }

    if (action === "check_replies") {
      const { professors } = await listProfessors();
      const replies = await checkInboxReplies(professors);
      for (const r of replies) {
        await updateProfessor(r.professorId, {
          status: "replied",
          replied_at: new Date().toISOString(),
          reply_snippet: r.snippet,
        });
        await addLog({
          professor_id: r.professorId,
          action: "reply_detected",
          summary: `Reply detected from ${r.name} (${r.email}): ${r.snippet}`,
          status: "ok",
        });
      }
      return NextResponse.json({ ok: true, replies });
    }

    if (action === "send_followups") {
      const { professors } = await listProfessors();
      const cutoff = Date.now() - (campaign.followup_after_days || 6) * 24 * 60 * 60 * 1000;
      const due = professors.filter(
        (p) =>
          p.status === "sent" &&
          (p.followup_count || 0) < (campaign.max_followups || 1) &&
          p.sent_at &&
          new Date(p.sent_at).getTime() <= cutoff
      );
      const sent: string[] = [];
      for (const p of due) {
        const res = await sendFollowupEmail(p, campaign);
        if (!res.testMode && !res.simulated) {
          await updateProfessor(p.id, {
            status: "followup_sent",
            followup_count: (p.followup_count || 0) + 1,
            last_followup_at: new Date().toISOString(),
          });
        }
        sent.push(`${p.name} → ${res.sentTo}`);
      }
      return NextResponse.json({ ok: true, count: sent.length, sent });
    }

    if (action === "full_cycle") {
      const { professors } = await listProfessors();
      const replies = await checkInboxReplies(professors);
      for (const r of replies) {
        await updateProfessor(r.professorId, {
          status: "replied",
          replied_at: new Date().toISOString(),
          reply_snippet: r.snippet,
        });
      }
      const { professors: refreshed } = await listProfessors();
      const nowMs = Date.now();
      const dueScheduled = refreshed.filter((p) => p.status === "scheduled" && p.scheduled_at && new Date(p.scheduled_at).getTime() <= nowMs);
      const dispatched: string[] = [];
      for (const p of dueScheduled) {
        const res = await sendProfessorEmail(p, campaign);
        if (!res.testMode && !res.simulated) {
          await updateProfessor(p.id, { status: "sent", sent_at: new Date().toISOString(), scheduled_at: null });
        }
        dispatched.push(`${p.name} → ${res.sentTo}`);
      }
      const stats = computeStats((await listProfessors()).professors);
      await sendSummaryNotification({
        campaign,
        stats,
        dispatched,
        newReplies: replies.map((r) => r.name),
        followupsSent: [],
        errors: [],
      });
      return NextResponse.json({ ok: true, dispatched: dispatched.length, replies: replies.length, stats });
    }

    if (action === "send_summary") {
      const { professors } = await listProfessors();
      const stats = computeStats(professors);
      const res = await sendSummaryNotification({
        campaign,
        stats,
        dispatched: [],
        newReplies: [],
        followupsSent: [],
        errors: [],
      });
      return NextResponse.json({ ok: true, simulated: res.simulated, stats });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Action failed") }, { status: 500 });
  }
}
